import { parseDecimalQ } from "./coords.ts";
import { HmdError } from "./errors.ts";
import { sha256 } from "./hash.ts";
import type { Bytes, J, Limits, Parsed, Q } from "./types.ts";

const utf8Decoder = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true });
const FORBIDDEN_KEYS = new Set(["__proto__", "constructor", "prototype"]);

function escapePointerToken(token: string): string {
  return token.replace(/~/g, "~0").replace(/\//g, "~1");
}

function fail(code: string, message: string, offset: number, observed: J = null): never {
  throw new HmdError({
    exit: 2,
    code,
    stage: "json",
    message,
    path: null,
    span: {
      tag: "json",
      start: offset as number & { readonly __brand: "offset" },
      size: 1 as number & { readonly __brand: "length" },
      parent: null,
    },
    profile: null,
    expected: "valid bounded strict JSON",
    observed,
    retryable: false,
  });
}

export function parse(b: Bytes, l: Limits): Parsed {
  if (b.byteLength > l.jsonBytes) {
    throw new HmdError({
      exit: 6,
      code: "JSON_BYTE_LIMIT",
      stage: "json",
      message: "JSON input exceeds configured byte limit.",
      path: null,
      span: null,
      profile: null,
      expected: { maxBytes: l.jsonBytes },
      observed: { byteLength: b.byteLength },
      retryable: false,
    });
  }

  // Reject UTF-8 BOM explicitly
  if (b.byteLength >= 3 && b[0] === 0xef && b[1] === 0xbb && b[2] === 0xbf) {
    fail("JSON_BOM_REJECTED", "UTF-8 BOM is not permitted in strict JSON input.", 0);
  }

  let text: string;
  try {
    text = utf8Decoder.decode(b);
  } catch {
    fail("JSON_INVALID_UTF8", "Input bytes are not valid UTF-8.", 0);
  }

  const raw = sha256(b);
  const decimal = new Map<string, Q>();
  let pos = 0;
  const len = text.length;

  function skipWs(): void {
    while (pos < len) {
      const c = text.charCodeAt(pos);
      if (c === 0x20 || c === 0x09 || c === 0x0a || c === 0x0d) {
        pos++;
      } else {
        break;
      }
    }
  }

  function parseString(): string {
    const start = pos;
    if (text.charCodeAt(pos) !== 0x22) {
      fail("JSON_EXPECTED_STRING", "Expected string opening quote.", pos);
    }
    pos++;
    let out = "";
    while (pos < len) {
      const ch = text.charCodeAt(pos);
      if (ch === 0x22) {
        pos++;
        return out;
      }
      if (ch < 0x20) {
        fail("JSON_UNESCAPED_CONTROL", "Unescaped control character in string.", pos);
      }
      if (ch === 0x5c) {
        pos++;
        if (pos >= len) fail("JSON_TRUNCATED_ESCAPE", "Truncated escape sequence.", pos);
        const esc = text.charCodeAt(pos);
        pos++;
        switch (esc) {
          case 0x22: out += '"'; break;
          case 0x5c: out += "\\"; break;
          case 0x2f: out += "/"; break;
          case 0x62: out += "\b"; break;
          case 0x66: out += "\f"; break;
          case 0x6e: out += "\n"; break;
          case 0x72: out += "\r"; break;
          case 0x74: out += "\t"; break;
          case 0x75: {
            const hex = text.slice(pos, pos + 4);
            if (!/^[0-9a-fA-F]{4}$/.test(hex)) {
              fail("JSON_INVALID_UNICODE_ESCAPE", "Invalid \\uXXXX escape.", pos);
            }
            pos += 4;
            const code = Number.parseInt(hex, 16);
            if (code >= 0xd800 && code <= 0xdbff) {
              // High surrogate must be followed by low surrogate
              if (text.slice(pos, pos + 2) !== "\\u") {
                fail("JSON_MALFORMED_SURROGATE", "Unpaired high surrogate in string.", pos - 6);
              }
              const lowHex = text.slice(pos + 2, pos + 6);
              if (!/^[0-9a-fA-F]{4}$/.test(lowHex)) {
                fail("JSON_INVALID_UNICODE_ESCAPE", "Invalid low surrogate \\uXXXX escape.", pos + 2);
              }
              const low = Number.parseInt(lowHex, 16);
              if (low < 0xdc00 || low > 0xdfff) {
                fail("JSON_MALFORMED_SURROGATE", "High surrogate not followed by low surrogate.", pos + 2);
              }
              pos += 6;
              out += String.fromCharCode(code, low);
            } else if (code >= 0xdc00 && code <= 0xdfff) {
              fail("JSON_MALFORMED_SURROGATE", "Unpaired low surrogate in string.", pos - 6);
            } else {
              out += String.fromCharCode(code);
            }
            break;
          }
          default:
            fail("JSON_INVALID_ESCAPE", "Invalid escape character.", pos - 1);
        }
      } else if (ch >= 0xd800 && ch <= 0xdbff) {
        if (pos + 1 >= len) {
          fail("JSON_MALFORMED_SURROGATE", "Unpaired raw high surrogate.", pos);
        }
        const low = text.charCodeAt(pos + 1);
        if (low < 0xdc00 || low > 0xdfff) {
          fail("JSON_MALFORMED_SURROGATE", "Malformed raw surrogate pair.", pos);
        }
        out += text.slice(pos, pos + 2);
        pos += 2;
      } else if (ch >= 0xdc00 && ch <= 0xdfff) {
        fail("JSON_MALFORMED_SURROGATE", "Unpaired raw low surrogate.", pos);
      } else {
        out += text[pos]!;
        pos++;
      }
    }
    fail("JSON_UNTERMINATED_STRING", "Unterminated string literal.", start);
  }

  function parseNumber(pointer: string): number {
    const start = pos;
    if (text[pos] === "-") pos++;
    if (pos >= len) fail("JSON_INVALID_NUMBER", "Truncated number.", start);
    if (text[pos] === "0") {
      pos++;
      if (pos < len && text.charCodeAt(pos) >= 0x30 && text.charCodeAt(pos) <= 0x39) {
        fail("JSON_LEADING_ZERO", "Leading zero not allowed in JSON number.", start);
      }
    } else if (text.charCodeAt(pos) >= 0x31 && text.charCodeAt(pos) <= 0x39) {
      while (pos < len && text.charCodeAt(pos) >= 0x30 && text.charCodeAt(pos) <= 0x39) pos++;
    } else {
      fail("JSON_INVALID_NUMBER", "Invalid number token.", start);
    }

    let isDecimal = false;
    let fracLen = 0;
    let expStr = "";
    if (pos < len && text[pos] === ".") {
      isDecimal = true;
      pos++;
      const fracStart = pos;
      if (pos >= len || text.charCodeAt(pos) < 0x30 || text.charCodeAt(pos) > 0x39) {
        fail("JSON_INVALID_NUMBER", "Expected digit after decimal point.", pos);
      }
      while (pos < len && text.charCodeAt(pos) >= 0x30 && text.charCodeAt(pos) <= 0x39) pos++;
      fracLen = pos - fracStart;
    }
    if (pos < len && (text[pos] === "e" || text[pos] === "E")) {
      isDecimal = true;
      pos++;
      const expStart = pos;
      if (pos < len && (text[pos] === "+" || text[pos] === "-")) pos++;
      if (pos >= len || text.charCodeAt(pos) < 0x30 || text.charCodeAt(pos) > 0x39) {
        fail("JSON_INVALID_NUMBER", "Expected digit in exponent.", pos);
      }
      while (pos < len && text.charCodeAt(pos) >= 0x30 && text.charCodeAt(pos) <= 0x39) pos++;
      expStr = text.slice(expStart, pos);
    }

    const lexeme = text.slice(start, pos);
    if (isDecimal) {
      const expBig = expStr.length > 0 ? BigInt(expStr) : 0n;
      const shift = expBig - BigInt(fracLen);
      if (shift > 1024n || shift < -1024n) {
        fail(
          "JSON_EXPONENT_LIMIT",
          `Decimal exponent shift ${shift.toString()} exceeds bound +/-1024.`,
          start,
          lexeme,
        );
      }
    }
    const num = Number(lexeme);
    if (!Number.isFinite(num)) {
      fail("JSON_NONFINITE_NUMBER", "Number is not finite.", start, lexeme);
    }
    if (!isDecimal && !Number.isSafeInteger(num)) {
      fail("JSON_UNSAFE_INTEGER", "Integer exceeds IEEE-754 safe integer range.", start, lexeme);
    }
    if (isDecimal) {
      decimal.set(pointer, parseDecimalQ(lexeme));
    }
    return Object.is(num, -0) ? 0 : num;
  }

  function parseValue(depth: number, pointer: string): J {
    if (depth > l.depth) {
      throw new HmdError({
        exit: 6,
        code: "JSON_DEPTH_LIMIT",
        stage: "json",
        message: "JSON nesting exceeds configured depth limit.",
        path: pointer,
        span: null,
        profile: null,
        expected: { maxDepth: l.depth },
        observed: { depth },
        retryable: false,
      });
    }
    skipWs();
    if (pos >= len) fail("JSON_UNEXPECTED_EOF", "Unexpected end of JSON input.", pos);
    const ch = text.charCodeAt(pos);
    if (ch === 0x7b) {
      // object
      pos++;
      const obj: Record<string, J> = Object.create(null) as Record<string, J>;
      const seenKeys = new Set<string>();
      skipWs();
      if (pos < len && text.charCodeAt(pos) === 0x7d) {
        pos++;
        return obj;
      }
      while (true) {
        skipWs();
        if (pos >= len || text.charCodeAt(pos) !== 0x22) {
          fail("JSON_EXPECTED_KEY", "Expected quoted object key.", pos);
        }
        const key = parseString();
        if (FORBIDDEN_KEYS.has(key)) {
          fail("JSON_PROTOTYPE_KEY", `Forbidden key "${key}" rejected.`, pos, key);
        }
        if (seenKeys.has(key)) {
          fail("JSON_DUPLICATE_KEY", `Duplicate object key "${key}".`, pos, key);
        }
        seenKeys.add(key);
        skipWs();
        if (pos >= len || text.charCodeAt(pos) !== 0x3a) {
          fail("JSON_EXPECTED_COLON", "Expected colon after object key.", pos);
        }
        pos++;
        const childPointer = pointer + "/" + escapePointerToken(key);
        obj[key] = parseValue(depth + 1, childPointer);
        skipWs();
        if (pos >= len) fail("JSON_UNTERMINATED_OBJECT", "Unterminated object.", pos);
        const sep = text.charCodeAt(pos);
        if (sep === 0x7d) {
          pos++;
          return obj;
        }
        if (sep !== 0x2c) {
          fail("JSON_EXPECTED_COMMA", "Expected ',' or '}' in object.", pos);
        }
        pos++;
      }
    }
    if (ch === 0x5b) {
      // array
      pos++;
      const arr: J[] = [];
      skipWs();
      if (pos < len && text.charCodeAt(pos) === 0x5d) {
        pos++;
        return arr;
      }
      let idx = 0;
      while (true) {
        const childPointer = pointer + "/" + String(idx);
        arr.push(parseValue(depth + 1, childPointer));
        idx++;
        skipWs();
        if (pos >= len) fail("JSON_UNTERMINATED_ARRAY", "Unterminated array.", pos);
        const sep = text.charCodeAt(pos);
        if (sep === 0x5d) {
          pos++;
          return arr;
        }
        if (sep !== 0x2c) {
          fail("JSON_EXPECTED_COMMA", "Expected ',' or ']' in array.", pos);
        }
        pos++;
      }
    }
    if (ch === 0x22) return parseString();
    if (ch === 0x74) {
      if (text.slice(pos, pos + 4) === "true") {
        pos += 4;
        return true;
      }
      fail("JSON_INVALID_LITERAL", "Invalid literal starting with 't'.", pos);
    }
    if (ch === 0x66) {
      if (text.slice(pos, pos + 5) === "false") {
        pos += 5;
        return false;
      }
      fail("JSON_INVALID_LITERAL", "Invalid literal starting with 'f'.", pos);
    }
    if (ch === 0x6e) {
      if (text.slice(pos, pos + 4) === "null") {
        pos += 4;
        return null;
      }
      fail("JSON_INVALID_LITERAL", "Invalid literal starting with 'n'.", pos);
    }
    if (ch === 0x2d || (ch >= 0x30 && ch <= 0x39)) {
      return parseNumber(pointer);
    }
    fail("JSON_UNEXPECTED_TOKEN", `Unexpected token "${text[pos]}".`, pos);
  }

  const value = parseValue(0, "");
  skipWs();
  if (pos !== len) {
    fail("JSON_TRAILING_INPUT", "Unexpected trailing content after JSON value.", pos);
  }
  return { value, decimal, raw };
}
