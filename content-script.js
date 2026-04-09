if (!globalThis.__docsToLlmContentScriptLoaded) {
  globalThis.__docsToLlmContentScriptLoaded = true;

chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  if (message?.type !== "extract-doc-page") {
    return false;
  }

  try {
    const payload = extractPage();
    sendResponse({ ok: true, payload });
  } catch (error) {
    sendResponse({
      ok: false,
      error: error instanceof Error ? error.message : String(error)
    });
  }

  return false;
});

function extractPage() {
  const root = findContentRoot();
  const title = document.title?.trim() || firstText("h1") || "Documentation";
  const description = getDescription();
  const markdown = serializeNode(root).trim();

  return {
    title,
    url: location.href,
    description,
    markdown: markdown || "_No meaningful content extracted from this page._"
  };
}

function findContentRoot() {
  const preferredSelectors = [
    "main",
    "article",
    "[role='main']",
    ".content",
    ".documentation",
    ".docs-content",
    ".doc-content",
    ".markdown",
    ".theme-doc-markdown",
    ".prose"
  ];

  for (const selector of preferredSelectors) {
    const node = document.querySelector(selector);
    if (node && getVisibleTextLength(node) > 500) {
      return node;
    }
  }

  const candidates = [...document.querySelectorAll("main, article, section, div")]
    .map((node) => ({ node, score: scoreNode(node) }))
    .filter((item) => item.score > 200)
    .sort((a, b) => b.score - a.score);

  return candidates[0]?.node || document.body;
}

function scoreNode(node) {
  if (!(node instanceof HTMLElement)) {
    return 0;
  }

  const textLength = getVisibleTextLength(node);
  const headingCount = node.querySelectorAll("h1, h2, h3").length;
  const codeCount = node.querySelectorAll("pre, code").length;
  const linkDensity = getLinkDensity(node);

  return textLength + headingCount * 120 + codeCount * 80 - linkDensity * 500;
}

function getVisibleTextLength(node) {
  if (!(node instanceof HTMLElement)) {
    return 0;
  }

  const style = window.getComputedStyle(node);
  if (style.display === "none" || style.visibility === "hidden") {
    return 0;
  }

  return (node.innerText || "").replace(/\s+/g, " ").trim().length;
}

function getLinkDensity(node) {
  const textLength = Math.max(getVisibleTextLength(node), 1);
  const linkTextLength = [...node.querySelectorAll("a")]
    .map((link) => (link.innerText || "").trim().length)
    .reduce((sum, value) => sum + value, 0);

  return linkTextLength / textLength;
}

function serializeNode(root) {
  const blocks = [];

  for (const child of root.childNodes) {
    visitNode(child, blocks, 0);
  }

  return cleanupMarkdown(blocks.join("\n"));
}

function visitNode(node, blocks, listDepth) {
  if (node.nodeType === Node.TEXT_NODE) {
    const text = normalizeText(node.textContent || "");
    if (text) {
      blocks.push(text);
    }
    return;
  }

  if (!(node instanceof HTMLElement)) {
    return;
  }

  if (shouldSkip(node)) {
    return;
  }

  const tag = node.tagName.toLowerCase();

  if (/^h[1-6]$/.test(tag)) {
    const level = Number(tag[1]);
    const text = inlineText(node);
    if (text) {
      blocks.push(`${"#".repeat(level)} ${text}`, "");
    }
    return;
  }

  if (tag === "p") {
    const text = inlineText(node);
    if (text) {
      blocks.push(text, "");
    }
    return;
  }

  if (tag === "pre") {
    const code = node.innerText.replace(/\n+$/, "");
    if (code.trim()) {
      blocks.push("```", code, "```", "");
    }
    return;
  }

  if (tag === "code") {
    const text = node.innerText.trim();
    if (text) {
      blocks.push(`\`${text}\``);
    }
    return;
  }

  if (tag === "ul" || tag === "ol") {
    const items = [...node.children].filter((child) => child.tagName?.toLowerCase() === "li");
    items.forEach((item, index) => {
      const marker = tag === "ol" ? `${index + 1}.` : "-";
      const prefix = `${"  ".repeat(listDepth)}${marker} `;
      const text = inlineListText(item);
      if (text) {
        const itemLines = text.split("\n").filter(Boolean);
        if (itemLines.length) {
          blocks.push(prefix + itemLines[0]);
          for (const line of itemLines.slice(1)) {
            blocks.push(`${"  ".repeat(listDepth + 1)}${line}`);
          }
        }
      }

      const nestedLists = [...item.children].filter((child) => {
        const childTag = child.tagName?.toLowerCase();
        return childTag === "ul" || childTag === "ol";
      });

      nestedLists.forEach((nested) => visitNode(nested, blocks, listDepth + 1));
    });
    blocks.push("");
    return;
  }

  if (tag === "table") {
    const table = serializeTable(node);
    if (table) {
      blocks.push(table, "");
    }
    return;
  }

  if (tag === "blockquote") {
    const text = inlineText(node);
    if (text) {
      blocks.push(`> ${text}`, "");
    }
    return;
  }

  if (tag === "hr") {
    blocks.push("---", "");
    return;
  }

  for (const child of node.childNodes) {
    visitNode(child, blocks, listDepth);
  }
}

function serializeTable(table) {
  const rows = [...table.querySelectorAll("tr")]
    .map((row) =>
      [...row.children].map((cell) => normalizeText(cell.innerText || "").replace(/\|/g, "\\|"))
    )
    .filter((row) => row.some(Boolean));

  if (!rows.length) {
    return "";
  }

  const columnCount = Math.max(...rows.map((row) => row.length));
  const normalizedRows = rows.map((row) => {
    const nextRow = [...row];
    while (nextRow.length < columnCount) {
      nextRow.push("");
    }
    return nextRow;
  });

  const header = normalizedRows[0];
  const separator = new Array(columnCount).fill("---");
  const body = normalizedRows.slice(1);

  return [
    `| ${header.join(" | ")} |`,
    `| ${separator.join(" | ")} |`,
    ...body.map((row) => `| ${row.join(" | ")} |`)
  ].join("\n");
}

function shouldSkip(node) {
  const tag = node.tagName.toLowerCase();
  if (
    [
      "script",
      "style",
      "noscript",
      "svg",
      "img",
      "video",
      "audio",
      "canvas",
      "form",
      "button",
      "input",
      "textarea",
      "select",
      "nav",
      "footer",
      "aside"
    ].includes(tag)
  ) {
    return true;
  }

  const style = window.getComputedStyle(node);
  if (style.display === "none" || style.visibility === "hidden") {
    return true;
  }

  const text = (node.innerText || "").trim();
  if (!text && !node.querySelector("pre, table, ul, ol")) {
    return true;
  }

  return false;
}

function inlineText(node) {
  const cloned = node.cloneNode(true);
  const walker = document.createTreeWalker(cloned, NodeFilter.SHOW_ELEMENT);
  const toRemove = [];

  while (walker.nextNode()) {
    const current = walker.currentNode;
    if (!(current instanceof HTMLElement)) {
      continue;
    }

    const tag = current.tagName.toLowerCase();
    if (["script", "style", "noscript", "button", "svg"].includes(tag)) {
      toRemove.push(current);
      continue;
    }

    if (tag === "a") {
      const text = normalizeText(current.textContent || "");
      const href = current.getAttribute("href");
      current.textContent = href && href !== text ? `${text} (${href})` : text;
    }

    if (tag === "br") {
      current.replaceWith("\n");
      continue;
    }

    if (isLineBreakElement(tag)) {
      if (!current.textContent?.startsWith("\n")) {
        current.prepend("\n");
      }
      if (!current.textContent?.endsWith("\n")) {
        current.append("\n");
      }
    }
  }

  toRemove.forEach((nodeToRemove) => nodeToRemove.remove());
  return formatInlineText(cloned.textContent || "");
}

function inlineListText(node) {
  const text = inlineText(node);
  return text
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean)
    .join("\n");
}

function normalizeText(text) {
  return text.replace(/\s+/g, " ").replace(/\u00a0/g, " ").trim();
}

function cleanupMarkdown(markdown) {
  return markdown
    .replace(/([^\s])((?:GET|POST|PUT|PATCH|DELETE|HEAD|OPTIONS|TRACE)\s*\/)/g, "$1\n$2")
    .replace(/([^\s])((?:get|post|put|patch|delete|head|options|trace)\s*\/)/g, "$1\n$2")
    .replace(/((?:GET|POST|PUT|PATCH|DELETE|HEAD|OPTIONS|TRACE|get|post|put|patch|delete|head|options|trace)\s*\/[^\s`]+)/g, "`$1`")
    .replace(/([а-яёa-z])(-\s)/gi, "$1\n$2")
    .replace(/\n{3,}/g, "\n\n")
    .replace(/[ \t]+\n/g, "\n")
    .trim();
}

function formatInlineText(text) {
  return text
    .replace(/\u00a0/g, " ")
    .replace(/[ \t]*\n[ \t]*/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .split("\n")
    .map((line) => normalizeInlineLine(line))
    .filter((line, index, lines) => line || (index > 0 && lines[index - 1]))
    .join("\n")
    .trim();
}

function normalizeInlineLine(text) {
  return text.replace(/\s+/g, " ").trim();
}

function isLineBreakElement(tag) {
  return [
    "div",
    "section",
    "article",
    "header",
    "footer",
    "li",
    "p",
    "tr",
    "td",
    "th",
    "dl",
    "dt",
    "dd"
  ].includes(tag);
}

function getDescription() {
  return (
    document.querySelector("meta[name='description']")?.content?.trim() ||
    document.querySelector("meta[property='og:description']")?.content?.trim() ||
    ""
  );
}

function firstText(selector) {
  return document.querySelector(selector)?.textContent?.trim() || "";
}
}
