import ts from "typescript";

const decoder = new TextDecoder();
const encoder = new TextEncoder();
const MAX_CANDIDATES = 16;
const GAME_WORD =
  /(?:speed|velocity|gravity|lives?|health|hp|time|timer|score|points?|jump|bounce|size|scale|spawn|enemy|damage|power|force|cooldown|ammo|fuel|level|wave|coin|gold|range|rate|delay|duration|distance|friction)/i;
const LAYOUT_WORD =
  /(?:^|[_$])(x|y|z|width|height|left|right|top|bottom|margin|padding|offset|index|row|col|column|rgb|rgba|alpha|opacity|font|line|canvas|screen|viewport)(?:$|[_$])/i;
const PLATFORM_WORD =
  /(?:text|frame|render|draw|shader|vertex|attrib|pointer|canvas|dom|css|font|audio|sound|music|gain|frequency|volume|filter|cutoff|vibrate|timeout|interval|animation|ramp|oscillator|event|mouse|touch|device|network|request|response)/i;
const CALL_GAME_WORD =
  /(?:jump|gravity|spawn|enemy|lives?|health|hp|damage|ammo|fuel|bounce|score|points?|coin|gold|level|wave|player)/i;
const LIBRARY_FILE =
  /(?:^|\/)(?:jquery|phaser|pixi|three|matter|box2d|vendor|bundle|runtime)(?:[.-]|$)/i;

function numberFromText(text) {
  const value = Number(text.replaceAll("_", ""));
  return Number.isFinite(value) ? value : undefined;
}

function textFiles(files) {
  return Object.entries(files)
    .filter(([file]) => /\.(?:[cm]?js|html?)$/i.test(file))
    .map(([file, bytes]) => [file, decoder.decode(bytes)]);
}

function scriptsIn(file, source) {
  if (!/\.html?$/i.test(file)) return [{ source, offset: 0 }];
  const scripts = [];
  const expression = /<script\b([^>]*)>([\s\S]*?)<\/script\s*>/gi;
  for (const match of source.matchAll(expression)) {
    const attributes = match[1] ?? "";
    const type = /\btype\s*=\s*(["'])(.*?)\1/i
      .exec(attributes)?.[2]
      ?.toLowerCase();
    if (
      /\bsrc\s*=/i.test(attributes) ||
      (type && !/(?:javascript|ecmascript|module)/.test(type))
    )
      continue;
    const body = match[2] ?? "";
    scripts.push({
      source: body,
      offset: match.index + match[0].indexOf(">") + 1,
    });
  }
  return scripts;
}

function unsafeSource(file, source) {
  if (
    source.length > 160_000 ||
    (LIBRARY_FILE.test(file) && source.length > 8_000)
  )
    return true;
  const lines = source.split(/\r?\n/).length;
  // A large one-line file is overwhelmingly likely to be a bundled library or
  // obfuscated output. Small JS13k submissions are still worth examining.
  return source.length > 24_000 && lines < 5;
}

function nameFromExpression(node) {
  if (!node) return "";
  if (ts.isIdentifier(node)) return node.text;
  if (ts.isPropertyAccessExpression(node)) return node.name.text;
  if (
    ts.isElementAccessExpression(node) &&
    ts.isStringLiteral(node.argumentExpression)
  )
    return node.argumentExpression.text;
  if (ts.isParenthesizedExpression(node))
    return nameFromExpression(node.expression);
  return "";
}

function propertyName(node) {
  if (!node) return "";
  if (
    ts.isIdentifier(node) ||
    ts.isStringLiteral(node) ||
    ts.isNumericLiteral(node)
  )
    return node.text;
  if (ts.isComputedPropertyName(node) && ts.isStringLiteral(node.expression))
    return node.expression.text;
  return "";
}

function ownerForLiteral(node) {
  const parent = node.parent;
  if (!parent) return undefined;
  if (ts.isVariableDeclaration(parent) && parent.initializer === node)
    return { name: nameFromExpression(parent.name), score: 100 };
  if (ts.isPropertyAssignment(parent) && parent.initializer === node)
    return { name: propertyName(parent.name), score: 98 };
  if (ts.isPropertyDeclaration(parent) && parent.initializer === node)
    return { name: propertyName(parent.name), score: 98 };
  if (ts.isParameter(parent) && parent.initializer === node)
    return { name: nameFromExpression(parent.name), score: 94 };
  if (
    ts.isBinaryExpression(parent) &&
    parent.right === node &&
    ts.isAssignmentOperator(parent.operatorToken.kind)
  )
    return { name: nameFromExpression(parent.left), score: 96 };
  if (
    ts.isBinaryExpression(parent) &&
    (parent.operatorToken.kind === ts.SyntaxKind.GreaterThanToken ||
      parent.operatorToken.kind === ts.SyntaxKind.GreaterThanEqualsToken ||
      parent.operatorToken.kind === ts.SyntaxKind.LessThanToken ||
      parent.operatorToken.kind === ts.SyntaxKind.LessThanEqualsToken)
  )
    return {
      name: nameFromExpression(
        parent.left === node ? parent.right : parent.left,
      ),
      score: 68,
    };
  if (ts.isCallExpression(parent))
    return {
      name: nameFromExpression(parent.expression),
      score: 76,
      call: true,
    };
  return undefined;
}

function hasUnaryPrefix(node) {
  let current = node.parent;
  while (current && ts.isParenthesizedExpression(current))
    current = current.parent;
  return Boolean(current && ts.isPrefixUnaryExpression(current));
}

function isLoopControl(node) {
  let current = node;
  while (current.parent) {
    const parent = current.parent;
    if (
      ts.isForStatement(parent) &&
      (parent.initializer === current ||
        parent.condition === current ||
        parent.incrementor === current)
    )
      return true;
    if (
      ts.isForInStatement(parent) ||
      ts.isForOfStatement(parent) ||
      ts.isFunctionLike(parent)
    )
      return false;
    current = parent;
  }
  return false;
}

function normalizedWords(name) {
  return name
    .replace(/([a-z])([A-Z])/g, "$1 $2")
    .replace(/[_$-]+/g, " ")
    .trim();
}

function isGameName(name, call = false) {
  const words = normalizedWords(name);
  return (
    GAME_WORD.test(words) &&
    !LAYOUT_WORD.test(words) &&
    !PLATFORM_WORD.test(words) &&
    (!call || CALL_GAME_WORD.test(words))
  );
}

function bounds(name, value) {
  const integer = Number.isInteger(value);
  const words = normalizedWords(name).toLowerCase();
  let min;
  let max;
  if (/lives?|health|\bhp\b|ammo|level|wave/.test(words)) {
    min = 1;
    max = Math.min(999, Math.max(10, value * 4));
  } else if (/time|timer|delay|duration|cooldown|spawn/.test(words)) {
    min = integer ? 1 : decimalStep(value);
    max = Math.min(86_400, Math.max(integer ? 30 : 1, value * 4));
  } else if (/score|points?|coin|gold/.test(words)) {
    min = 1;
    max = Math.min(1_000_000, Math.max(100, value * 5));
  } else {
    min = integer ? 1 : decimalStep(value);
    max = Math.min(100_000, Math.max(integer ? 10 : 1, value * 4));
  }
  const step = integer ? 1 : decimalStep(value);
  min = Math.min(min, value);
  max = Math.max(max, value);
  return { min, max, step };
}

function decimalStep(value) {
  const digits = Math.min(
    4,
    Math.max(1, String(value).split(".")[1]?.replace(/0+$/, "").length ?? 0),
  );
  return 10 ** -digits;
}

function labelFor(name) {
  const label = normalizedWords(name)
    .toLowerCase()
    .replace(/\b\w/g, (char) => char.toUpperCase());
  return label || "Game value";
}

function contextFor(source, start, end) {
  const before = Math.max(0, start - 48);
  const after = Math.min(source.length, end + 72);
  return source.slice(before, after);
}

/**
 * Extracts high-confidence editable numeric literals without executing game code.
 * @param {Record<string, Uint8Array>} files
 */
export function extractParams(files) {
  const candidates = [];
  for (const [file, source] of textFiles(files)) {
    if (unsafeSource(file, source)) continue;
    for (const script of scriptsIn(file, source)) {
      const sourceFile = ts.createSourceFile(
        file,
        script.source,
        ts.ScriptTarget.Latest,
        true,
        ts.ScriptKind.JS,
      );
      const visit = (node) => {
        if (
          ts.isNumericLiteral(node) &&
          !hasUnaryPrefix(node) &&
          !isLoopControl(node)
        ) {
          const value = numberFromText(node.text);
          const owner = ownerForLiteral(node);
          if (
            value !== undefined &&
            value > 0 &&
            value <= 1_000_000 &&
            owner &&
            isGameName(owner.name, owner.call)
          ) {
            const start = script.offset + node.getStart(sourceFile);
            const end = script.offset + node.getEnd();
            const range = bounds(owner.name, value);
            candidates.push({
              id: `${file}:${start}:${end}`,
              label: labelFor(owner.name),
              default: value,
              ...range,
              file,
              start,
              end,
              context: contextFor(source, start, end),
              confidence: owner.score + (/[A-Z_]/.test(owner.name) ? 1 : 0),
            });
          }
        }
        ts.forEachChild(node, visit);
      };
      visit(sourceFile);
    }
  }
  return candidates
    .sort(
      (left, right) =>
        right.confidence - left.confidence ||
        left.file.localeCompare(right.file) ||
        left.start - right.start,
    )
    .slice(0, MAX_CANDIDATES)
    .map(({ confidence, ...candidate }) => candidate);
}

function validParam(param) {
  return (
    param &&
    typeof param.id === "string" &&
    typeof param.file === "string" &&
    Number.isInteger(param.start) &&
    Number.isInteger(param.end) &&
    param.start >= 0 &&
    param.end > param.start &&
    [param.default, param.min, param.max, param.step].every(Number.isFinite) &&
    param.step > 0 &&
    param.min <= param.default &&
    param.default <= param.max
  );
}

function matchesStep(value, param) {
  const steps = (value - param.min) / param.step;
  return Math.abs(steps - Math.round(steps)) < 1e-8;
}

/**
 * Applies validated literal replacements to a new ZIP file mapping.
 * @param {Record<string, Uint8Array>} files
 * @param {Array<{id:string, file:string, start:number, end:number, default:number, min:number, max:number, step:number}>} params
 * @param {Record<string, number>} values
 */
export function applyParams(files, params, values) {
  if (!Array.isArray(params) || !values || typeof values !== "object")
    throw new Error("Invalid parameter request");
  const byId = new Map(params.map((param) => [param?.id, param]));
  const selected = Object.entries(values);
  const edits = new Map();
  for (const [id, value] of selected) {
    const param = byId.get(id);
    if (
      !validParam(param) ||
      !Number.isFinite(value) ||
      value < param.min ||
      value > param.max ||
      !matchesStep(value, param)
    )
      throw new Error(`Rejected parameter: ${id}`);
    if (!files[param.file])
      throw new Error(`Missing parameter file: ${param.file}`);
    const source = decoder.decode(files[param.file]);
    const original = numberFromText(source.slice(param.start, param.end));
    if (original === undefined || original !== param.default)
      throw new Error(`Stale parameter: ${id}`);
    const fileEdits = edits.get(param.file) ?? [];
    if (
      fileEdits.some((edit) => param.start < edit.end && param.end > edit.start)
    )
      throw new Error(`Overlapping parameter: ${id}`);
    fileEdits.push({ ...param, value });
    edits.set(param.file, fileEdits);
  }
  const result = { ...files };
  for (const [file, fileEdits] of edits) {
    let source = decoder.decode(files[file]);
    for (const edit of fileEdits.sort(
      (left, right) => right.start - left.start,
    ))
      source =
        source.slice(0, edit.start) +
        String(edit.value) +
        source.slice(edit.end);
    result[file] = encoder.encode(source);
  }
  return result;
}
