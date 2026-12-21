import CodeFlask from "https://cdn.jsdelivr.net/npm/codeflask@1.4.1/+esm";
globalThis.CodeFlask = CodeFlask;

const output = document.querySelector("#output");
const initialCode = document.querySelector("#code").innerHTML;

const prismGrammar = {
  comment: {
    pattern: /\/\/.*/,
    greedy: true,
  },
  function: /([a-z_][a-z0-9_]+)(?=\()/,
  keyword:
    /\b(use|case|if|@external|@deprecated|fn|import|let|assert|try|pub|type|opaque|const|panic|todo|as|echo)\b/,
  symbol: {
    pattern: /([A-Z][A-Za-z0-9_]+)/,
    greedy: true,
  },
  operator: {
    pattern:
      /(<<|>>|<-|->|\|>|<>|\.\.|<=\.?|>=\.?|==\.?|!=\.?|<\.?|>\.?|&&|\|\||\+\.?|-\.?|\/\.?|\*\.?|%\.?|=)/,
    greedy: true,
  },
  string: {
    pattern: /"((?:[^"\\]|\\.)*)"/,
    greedy: true,
  },
  module: {
    pattern: /([a-z][a-z0-9_]*)\.(?!{)/,
    inside: {
      punctuation: /\./,
    },
    alias: "keyword",
  },
  punctuation: /[.\\:,{}()]/,
  number:
    /\b(?:0b[0-1]+|0o[0-7]+|[[:digit:]][[:digit:]_]*(\\.[[:digit:]]*)?|0x[[:xdigit:]]+)\b/,
};

function clearOutput() {
  while (output.firstChild) {
    output.removeChild(output.firstChild);
  }
}

function appendOutput(content, className) {
  if (!content) return;
  const escapedContent = escapeHtml(content);
  const formattedContent = highlightEchoPath(escapedContent);
  const element = document.createElement("pre");
  const code = document.createElement("code");
  code.innerHTML = formattedContent;
  element.appendChild(code);
  element.className = className;
  output.appendChild(element);
}

function escapeHtml(content) {
  const div = document.createElement("div");
  div.textContent = content;
  return div.innerHTML;
}

function highlightEchoPath(content) {
  if (typeof content !== "string") return content;
  const pathRegex = /(^src\/main.gleam:\d+$)/gm;
  const newContent = content.replace(
    pathRegex,
    '<span class="echo-path">$1</span>',
  );
  return newContent;
}

const editor = new CodeFlask("#editor-target", {
  language: "gleam",
  defaultTheme: false,
});
editor.addLanguage("gleam", prismGrammar);
editor.updateCode(initialCode);

function debounce(fn, delay) {
  let timer = null;
  return (...args) => {
    clearTimeout(timer);
    timer = setTimeout(() => fn(...args), delay);
  };
}

// Whether the worker is currently working or not, used to avoid sending
// multiple messages to the worker at once.
// This will be true when the worker is compiling and executing the code, but
// this first time it is as the worker is initialising.
let workerWorking = true;
let queuedWork = undefined;
const worker = new Worker("/worker.js", { type: "module" });

function sendToWorker(code) {
  if (workerWorking) {
    queuedWork = code;
    return;
  }
  workerWorking = true;
  worker.postMessage(code);
}

worker.onmessage = (event) => {
  // Handle the result of the compilation and execution
  const result = event.data;
  clearOutput();
  if (result.log) appendOutput(result.log, "log");
  if (result.error) appendOutput(result.error, "error");
  for (const warning of result.warnings || []) {
    appendOutput(warning, "warning");
  }

  // Deal with any queued work
  workerWorking = false;
  if (queuedWork) sendToWorker(queuedWork);
  queuedWork = undefined;
};

editor.onUpdate(debounce((code) => sendToWorker(code), 200));
editor.handleSelfClosingCharacters = (e) => handleSelfClosingCharacters(e);

/**
 * Replaces CodeFlask's handling of "self-closing characters" in order to
 * prevent `<` (used for `<-`, `<.` and `<`) from auto-inserting `>`.
 *
 * See also CodeFlask.handleSelfClosingCharacters(e)
 */
function handleSelfClosingCharacters(e) {
  const openChars = ["(", "[", "{", "'", '"'];
  const closeChars = [")", "]", "}", "'", '"'];
  const key = e.key;

  if (!openChars.includes(key) && !closeChars.includes(key)) {
    return;
  } else {
    editor.closeCharacter(key);
  }
}
