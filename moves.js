// Turns what you type (later: what you say) into one legal move.
// `chess` is a chess.js game; nothing here changes it.

const PIECES = { king: "k", queen: "q", rook: "r", bishop: "b", knight: "n", pawn: "p" };
export const NAMES = { k: "king", q: "queen", r: "rook", b: "bishop", n: "knight", p: "pawn" };

// Words that mean something else. Add the mistakes speech recognition makes here.
const REPLACE = {
  night: "knight", see: "c", sea: "c", be: "b", bee: "b", dee: "d", gee: "g", takes: "x", take: "x", captures: "x", capture: "x",
  one: "1", two: "2", three: "3", four: "4", five: "5", six: "6", seven: "7", eight: "8",
  alpha: "a", bravo: "b", charlie: "c", delta: "d", echo: "e", foxtrot: "f", golf: "g", hotel: "h",
};
const IGNORE = new Set(["to", "the", "my", "move", "on", "from", "check", "checkmate"]);

// Returns { move } when exactly one legal move fits, otherwise { error }.
export function parseMove(input, chess) {
  const legal = chess.moves({ verbose: true });
  const typed = input.trim();

  // Standard notation such as Nf3, exd5 or O-O.
  const exact = legal.find((m) => m.san.replace(/[+#]/g, "") === typed.replace(/[+#]/g, ""));
  if (exact) return { move: exact };

  const words = typed.toLowerCase().replace(/[^a-z0-9 ]/g, " ").split(/\s+/)
    .map((w) => REPLACE[w] ?? w)
    .filter((w) => w && !IGNORE.has(w));

  if (words.some((w) => w.startsWith("castle"))) {
    const text = words.join(" ");
    const flags = [];
    if (!/queen|long/.test(text)) flags.push("k");
    if (!/king|short/.test(text)) flags.push("q");
    return pick(legal.filter((m) => flags.some((f) => m.flags.includes(f))));
  }

  // "e 2" and "e2" are the same thing.
  const tokens = words.join(" ").replace(/\b([a-h]) ([1-8])\b/g, "$1$2").split(" ");

  let piece, promotion, fromFile, capture = false, promoting = false;
  const squares = [];
  for (const token of tokens) {
    if (token === "x") capture = true;
    else if (/^promot|^equals$/.test(token)) promoting = true;
    else if (token in PIECES) {
      // A second piece name, or one after "promote", is what a pawn turns into.
      if (promoting || piece || squares.length) promotion = PIECES[token];
      else piece = PIECES[token];
    } else if (/^[a-h][1-8]$/.test(token)) squares.push(token);
    else if (/^[a-h]$/.test(token)) fromFile = token;
    else return { error: `I didn't understand "${token}".` };
  }
  if (squares.length < 1 || squares.length > 2) return { error: "Say which square to move to." };

  const to = squares[squares.length - 1];
  const from = squares.length === 2 ? squares[0] : undefined;
  // A bare square such as "e4" means a pawn move.
  if (!piece && !from) piece = "p";

  return pick(legal.filter((m) =>
    m.to === to &&
    (!from || m.from === from) &&
    (!piece || m.piece === piece) &&
    (!fromFile || m.from[0] === fromFile) &&
    (!promotion || m.promotion === promotion) &&
    (!capture || m.captured)));
}

function pick(matches) {
  if (matches.length === 1) return { move: matches[0] };
  if (matches.length === 0) return { error: "That isn't a legal move." };
  if (matches.every((m) => m.promotion)) return { error: "Promote to what? For example: e8 queen." };
  const options = matches.map((m) => `${NAMES[m.piece]} ${m.from} to ${m.to}`).join(", or ");
  return { error: `Which one: ${options}?` };
}

export function describe(move) {
  let text;
  if (move.flags.includes("k")) text = "castles kingside";
  else if (move.flags.includes("q")) text = "castles queenside";
  else {
    text = `${NAMES[move.piece]} ${move.from} ${move.captured ? "takes " + NAMES[move.captured] + " on" : "to"} ${move.to}`;
    if (move.promotion) text += `, promotes to ${NAMES[move.promotion]}`;
  }
  if (move.san.endsWith("#")) text += ", checkmate";
  else if (move.san.endsWith("+")) text += ", check";
  return text;
}

// Answers "where ..." and "what's on e4". Returns null if it isn't a question.
// `me` is the side you play ("w" or "b"), so that "my" and "your" make sense.
export function answerQuestion(input, chess, me = "w") {
  const words = input.toLowerCase().replace(/['’]/g, "").replace(/[^a-z0-9 ]/g, " ").trim()
    .split(/\s+/).map((w) => REPLACE[w] ?? w);
  const text = words.join(" ").replace(/\b([a-h]) ([1-8])\b/g, "$1$2");
  const colorName = { w: "white", b: "black" };

  if (/^(whats|what is|what|whos|who is)\b/.test(text)) {
    const square = text.match(/\b[a-h][1-8]\b/)?.[0];
    if (!square) return "Name a square, for example: what's on e4.";
    const p = chess.get(square);
    return p ? `A ${colorName[p.color]} ${NAMES[p.type]} is on ${square}.` : `${square} is empty.`;
  }
  if (!words[0].startsWith("where")) return null;

  // Accept plurals: "knights" or "knight".
  const type = words.map((w) => PIECES[w.replace(/s$/, "")] ?? PIECES[REPLACE[w.replace(/s$/, "")]]).find(Boolean);
  let colors = ["w", "b"];
  if (/\bwhite\b/.test(text)) colors = ["w"];
  else if (/\bblack\b/.test(text)) colors = ["b"];
  else if (/\bmy\b/.test(text)) colors = [me];
  else if (/\b(your|his|their)\b/.test(text)) colors = [me === "w" ? "b" : "w"];

  const pieces = chess.board().flat().filter(Boolean);
  return colors.map((color) => {
    const found = pieces.filter((p) => p.color === color && (!type || p.type === type));
    const who = colorName[color].replace(/^./, (c) => c.toUpperCase());
    if (!type) return `${who}: ${found.map((p) => `${NAMES[p.type]} ${p.square}`).join(", ")}.`;
    if (!found.length) return `${who} has no ${NAMES[type]}s.`;
    return `${who} ${NAMES[type]}${found.length > 1 ? "s" : ""}: ${found.map((p) => p.square).join(", ")}.`;
  }).join(" ");
}

export const COMMANDS = { reset: "reset", undo: "undo", repeat: "repeat", stop: "stop", "stop listening": "stop" };
export const command = (text) => COMMANDS[text.toLowerCase().replace(/[^a-z ]/g, "").trim()];

// Speech recognition gives several guesses. Use the first that makes sense.
export function chooseGuess(guesses, chess, me = "w") {
  const understood = (g) => command(g) || answerQuestion(g, chess, me) || parseMove(g, chess).move;
  // An ambiguous move was heard fine, so ask about it instead of trying other guesses.
  const { error } = parseMove(guesses[0], chess);
  if (/^(Which one|Promote)/.test(error ?? "")) return guesses[0];
  return guesses.find(understood) ?? guesses[0];
}
