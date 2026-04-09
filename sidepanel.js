const elements = {
  targetLanguage: document.querySelector("#targetLanguage"),
  includeSourceUrl: document.querySelector("#includeSourceUrl"),
  convertButton: document.querySelector("#convertButton"),
  addButton: document.querySelector("#addButton"),
  copyButton: document.querySelector("#copyButton"),
  downloadButton: document.querySelector("#downloadButton"),
  copyCollectionButton: document.querySelector("#copyCollectionButton"),
  downloadCollectionButton: document.querySelector("#downloadCollectionButton"),
  showCurrentButton: document.querySelector("#showCurrentButton"),
  showCollectionButton: document.querySelector("#showCollectionButton"),
  clearCollectionButton: document.querySelector("#clearCollectionButton"),
  collectionList: document.querySelector("#collectionList"),
  collectionEmpty: document.querySelector("#collectionEmpty"),
  collectionTitle: document.querySelector("#collectionTitle"),
  openOptionsButton: document.querySelector("#openOptionsButton"),
  preview: document.querySelector("#preview"),
  status: document.querySelector("#status"),
  resultTitle: document.querySelector("#resultTitle"),
  resultMeta: document.querySelector("#resultMeta"),
  progressCard: document.querySelector("#progressCard"),
  progressStage: document.querySelector("#progressStage"),
  progressPercent: document.querySelector("#progressPercent"),
  progressHint: document.querySelector("#progressHint"),
  progressFill: document.querySelector("#progressFill")
};

const PROGRESS_STEPS = [
  { until: 18, label: "Reading page", hint: "Inspecting the active tab and locating the main documentation content." },
  { until: 46, label: "Extracting content", hint: "Collecting headings, paragraphs, lists, tables, and code blocks." },
  { until: 76, label: "Structuring Markdown", hint: "Turning the extracted content into an LLM-friendly Markdown document." },
  { until: 94, label: "Translating", hint: "Translating text blocks and preserving code blocks as-is." }
];

const COLLECTION_KEY = "docsCollection";

let lastOutput = "";
let lastResult = null;
let progressTimer = null;
let progressValue = 0;
let collection = [];
let selectedCollectionId = null;
let previewMode = "current";

init().catch((error) => {
  setStatus(error.message, true);
});

async function init() {
  const [settingsResponse, storedCollection] = await Promise.all([
    chrome.runtime.sendMessage({ type: "get-settings" }),
    loadCollection()
  ]);

  if (!settingsResponse?.ok) {
    throw new Error(settingsResponse?.error || "Failed to load settings");
  }

  applySettings(settingsResponse.settings);
  collection = storedCollection;
  if (collection.length) {
    selectedCollectionId = collection[0].id;
  }

  bindEvents();
  renderCollection();
  renderPreview();
}

function bindEvents() {
  elements.targetLanguage.addEventListener("change", onSettingsChanged);
  elements.includeSourceUrl.addEventListener("change", onSettingsChanged);
  elements.convertButton.addEventListener("click", onConvertClicked);
  elements.addButton.addEventListener("click", onAddClicked);
  elements.copyButton.addEventListener("click", onCopyClicked);
  elements.downloadButton.addEventListener("click", onDownloadClicked);
  elements.copyCollectionButton.addEventListener("click", onCopyCollectionClicked);
  elements.downloadCollectionButton.addEventListener("click", onDownloadCollectionClicked);
  elements.showCurrentButton.addEventListener("click", () => switchPreviewMode("current"));
  elements.showCollectionButton.addEventListener("click", () => switchPreviewMode("collection"));
  elements.clearCollectionButton.addEventListener("click", onClearCollectionClicked);
  elements.openOptionsButton.addEventListener("click", () => chrome.runtime.openOptionsPage());
}

function applySettings(settings) {
  elements.targetLanguage.value = settings.targetLanguage;
  elements.includeSourceUrl.checked = Boolean(settings.includeSourceUrl);
}

async function onSettingsChanged() {
  const payload = collectSettings();
  const response = await chrome.runtime.sendMessage({ type: "save-settings", payload });

  if (!response?.ok) {
    setStatus(response?.error || "Failed to save settings", true);
    return;
  }

  setStatus("Settings saved.");
}

function collectSettings() {
  return {
    targetLanguage: elements.targetLanguage.value,
    includeSourceUrl: elements.includeSourceUrl.checked
  };
}

async function onConvertClicked() {
  setWorkingState(true);
  startProgress();
  setStatus("Conversion started.");

  try {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    if (!tab?.id) {
      throw new Error("Active tab not found");
    }

    const response = await chrome.runtime.sendMessage({
      type: "convert-page",
      tabId: tab.id,
      settings: collectSettings()
    });

    if (!response?.ok) {
      throw new Error(response?.error || "Conversion failed");
    }

    finishProgress();
    lastOutput = response.output;
    lastResult = {
      id: createId(),
      title: response.title || "Preview",
      url: response.url || "",
      content: response.output,
      addedAt: new Date().toISOString()
    };
    previewMode = "current";
    renderPreview();
    updateActionStates(false);
    setStatus("Done. Review the result or add it to the collection.");
  } catch (error) {
    stopProgress(true);
    setStatus(error instanceof Error ? error.message : String(error), true);
  } finally {
    setWorkingState(false);
  }
}

async function onAddClicked() {
  if (!lastResult?.content) {
    return;
  }

  const existingIndex = collection.findIndex((item) => item.url && item.url === lastResult.url);
  const nextItem = {
    ...lastResult,
    id: existingIndex >= 0 ? collection[existingIndex].id : lastResult.id || createId(),
    addedAt: new Date().toISOString()
  };

  if (existingIndex >= 0) {
    collection[existingIndex] = nextItem;
    setStatus("Page updated in the collection.");
  } else {
    collection.unshift(nextItem);
    setStatus("Page added to the collection.");
  }

  selectedCollectionId = nextItem.id;
  await saveCollection(collection);
  renderCollection();
  renderPreview();
}

async function onCopyClicked() {
  if (!lastOutput) {
    return;
  }

  await navigator.clipboard.writeText(lastOutput);
  setStatus("Copied to clipboard.");
}

function onDownloadClicked() {
  if (!lastOutput) {
    return;
  }

  downloadMarkdown(lastOutput, elements.resultTitle.textContent || "docs-to-llm");
  setStatus("Markdown downloaded.");
}

async function onCopyCollectionClicked() {
  const content = buildCollectionDocument();
  if (!content) {
    return;
  }

  await navigator.clipboard.writeText(content);
  setStatus("Whole collection copied to clipboard.");
}

function onDownloadCollectionClicked() {
  const content = buildCollectionDocument();
  if (!content) {
    return;
  }

  downloadMarkdown(content, "docs-collection");
  setStatus("Whole collection downloaded.");
}

async function onClearCollectionClicked() {
  collection = [];
  selectedCollectionId = null;
  await saveCollection(collection);
  renderCollection();
  renderPreview();
  setStatus("Collection cleared.");
}

function setWorkingState(isWorking) {
  elements.convertButton.disabled = isWorking;
  elements.convertButton.textContent = isWorking ? "Converting..." : "Convert current page";
  updateActionStates(isWorking);
}

function setStatus(message, isError = false) {
  elements.status.textContent = message;
  elements.status.classList.toggle("error", isError);
}

function startProgress() {
  stopProgress(false);
  progressValue = 0;
  elements.progressCard.classList.remove("hidden");
  updateProgressUi(0);

  progressTimer = window.setInterval(() => {
    const target = getProgressTarget();
    if (progressValue >= target) {
      return;
    }

    progressValue = Math.min(progressValue + getProgressIncrement(progressValue), target);
    updateProgressUi(progressValue);
  }, 180);
}

function finishProgress() {
  stopProgress(false);
  progressValue = 100;
  updateProgressUi(progressValue, "Completed", "Your Markdown is ready.");
}

function stopProgress(isError) {
  if (progressTimer) {
    window.clearInterval(progressTimer);
    progressTimer = null;
  }

  if (isError) {
    elements.progressCard.classList.remove("hidden");
    updateProgressUi(progressValue, "Stopped", "The conversion stopped before completion.");
  }
}

function getProgressTarget() {
  if (elements.targetLanguage.value === "none") {
    return 88;
  }

  return 94;
}

function getProgressIncrement(currentValue) {
  if (currentValue < 28) {
    return 4;
  }

  if (currentValue < 62) {
    return 3;
  }

  return 1;
}

function updateProgressUi(value, forcedLabel, forcedHint) {
  const rounded = Math.max(0, Math.min(100, Math.round(value)));
  const step = PROGRESS_STEPS.find((item) => rounded <= item.until) || PROGRESS_STEPS[PROGRESS_STEPS.length - 1];

  elements.progressFill.style.width = `${rounded}%`;
  elements.progressPercent.textContent = `${rounded}%`;
  elements.progressStage.textContent = forcedLabel || step.label;
  elements.progressHint.textContent = forcedHint || step.hint;
}

function slugify(value) {
  return value
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9а-яё\s-]/gi, "")
    .replace(/\s+/g, "-")
    .replace(/-+/g, "-");
}

function formatNumber(value) {
  return new Intl.NumberFormat().format(value);
}

function updateActionStates(isWorking) {
  const hasCurrent = Boolean(lastOutput);
  const hasCollection = collection.length > 0;

  elements.addButton.disabled = isWorking || !hasCurrent;
  elements.copyButton.disabled = isWorking || !hasCurrent;
  elements.downloadButton.disabled = isWorking || !hasCurrent;
  elements.copyCollectionButton.disabled = isWorking || !hasCollection;
  elements.downloadCollectionButton.disabled = isWorking || !hasCollection;
  elements.clearCollectionButton.disabled = isWorking || !hasCollection;
}

function switchPreviewMode(mode) {
  previewMode = mode;
  elements.showCurrentButton.classList.toggle("is-active", mode === "current");
  elements.showCollectionButton.classList.toggle("is-active", mode === "collection");
  renderPreview();
}

function renderPreview() {
  elements.showCurrentButton.classList.toggle("is-active", previewMode === "current");
  elements.showCollectionButton.classList.toggle("is-active", previewMode === "collection");

  if (previewMode === "collection") {
    const collectionDocument = buildCollectionDocument();

    elements.resultTitle.textContent = "Combined collection";
    elements.resultMeta.textContent = collection.length
      ? `${collection.length} pages`
      : "Collection is empty";
    elements.preview.textContent =
      collectionDocument || "Add converted pages to the collection to build a multi-page Markdown pack.";
    return;
  }

  elements.resultTitle.textContent = lastResult?.title || "Preview";
  elements.resultMeta.textContent = lastOutput ? `${formatNumber(lastOutput.length)} chars` : "No result yet";
  elements.preview.textContent = lastOutput || "Your converted Markdown will appear here.";
}

function renderCollection() {
  elements.collectionList.innerHTML = "";
  elements.collectionEmpty.classList.toggle("hidden", collection.length > 0);
  elements.collectionTitle.textContent = collection.length
    ? `${collection.length} page${collection.length === 1 ? "" : "s"}`
    : "Collection";

  for (const item of collection) {
    const card = document.createElement("article");
    card.className = `collection-item${item.id === selectedCollectionId ? " is-selected" : ""}`;

    const infoButton = document.createElement("button");
    infoButton.type = "button";
    infoButton.className = "collection-item-main";
    infoButton.addEventListener("click", () => {
      selectedCollectionId = item.id;
      lastResult = item;
      lastOutput = item.content;
      previewMode = "current";
      renderCollection();
      renderPreview();
      updateActionStates(false);
      setStatus(`Showing saved page: ${item.title}`);
    });

    const title = document.createElement("strong");
    title.textContent = item.title || "Untitled page";
    infoButton.appendChild(title);

    const meta = document.createElement("span");
    meta.className = "collection-item-meta";
    meta.textContent = formatCollectionMeta(item);
    infoButton.appendChild(meta);

    const removeButton = document.createElement("button");
    removeButton.type = "button";
    removeButton.className = "collection-remove";
    removeButton.textContent = "Remove";
    removeButton.addEventListener("click", async () => {
      collection = collection.filter((entry) => entry.id !== item.id);
      if (selectedCollectionId === item.id) {
        selectedCollectionId = collection[0]?.id || null;
      }
      await saveCollection(collection);
      renderCollection();
      renderPreview();
      updateActionStates(false);
      setStatus("Page removed from the collection.");
    });

    card.appendChild(infoButton);
    card.appendChild(removeButton);
    elements.collectionList.appendChild(card);
  }

  updateActionStates(false);
}

function buildCollectionDocument() {
  if (!collection.length) {
    return "";
  }

  return [
    "# Documentation Collection",
    "",
    `- Pages: ${collection.length}`,
    `- Generated at: ${new Date().toISOString()}`,
    "",
    ...collection.flatMap((item, index) => [
      `---`,
      "",
      `## ${index + 1}. ${item.title || "Untitled page"}`,
      item.url ? `- Source: ${item.url}` : "",
      "",
      item.content.trim(),
      ""
    ].filter(Boolean))
  ].join("\n");
}

function formatCollectionMeta(item) {
  const hostname = item.url ? safeHostname(item.url) : "Saved page";
  const length = item.content ? `${formatNumber(item.content.length)} chars` : "0 chars";
  return `${hostname} • ${length}`;
}

function safeHostname(url) {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return "Saved page";
  }
}

function downloadMarkdown(content, rawName) {
  const blob = new Blob([content], { type: "text/markdown;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  const filename = slugify(rawName || "docs-to-llm") || "docs-to-llm";

  link.href = url;
  link.download = `${filename}.md`;
  link.click();

  URL.revokeObjectURL(url);
}

async function loadCollection() {
  const stored = await chrome.storage.local.get({ [COLLECTION_KEY]: [] });
  return Array.isArray(stored[COLLECTION_KEY]) ? stored[COLLECTION_KEY] : [];
}

async function saveCollection(items) {
  await chrome.storage.local.set({ [COLLECTION_KEY]: items });
}

function createId() {
  return `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}
