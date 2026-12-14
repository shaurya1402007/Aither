/**
 * Shared zero-dependency macOS Companion Bridge generator.
 * Used identically by both the backend (/api/aether/mac/script.mjs) and the
 * frontend one-click installer so the downloaded/copied script can NEVER
 * accidentally receive an HTML error or auth-proxy page.
 */
export function getMacBridgeAgentScript(): string {
  return `#!/usr/bin/env node
/**
 * AETHER Mac Companion Bridge v2 (Zero-Dependency Local Agent)
 * Securely connects your Mac to your AETHER Personal AI OS.
 *
 * Security & privacy guarantees:
 * - Zero arbitrary shell execution (uses execFile + strict allowlist + osascript argv only)
 * - Local loopback server binds strictly to 127.0.0.1 (never exposed to Wi-Fi/internet)
 * - Revocable 256-bit pairing token verified via SHA-256 + timingSafeEqual
 * - Supports macOS Keychain secret storage (no plaintext token in LaunchAgent plist)
 * - Strictly respects macOS TCC permissions (Automation, Full Disk Access, Accessibility, Contacts)
 * - Never fabricates messages or bypasses app sandboxing
 */

import { execFile, execFileSync, spawn } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';

const execFileAsync = promisify(execFile);

const SERVER_URL = (process.env.AETHER_SERVER_URL || '').replace(/\\/+$/, '');
const ALLOWED_ORIGIN = (process.env.AETHER_ALLOWED_ORIGIN || SERVER_URL || '').replace(/\\/+$/, '');
const LOCAL_PORT = Number(process.env.AETHER_LOCAL_PORT || 4789);
const KEYCHAIN_SERVICE = (process.env.AETHER_KEYCHAIN_SERVICE || '').trim();

function loadBridgeToken() {
  const fromEnv = (process.env.AETHER_BRIDGE_TOKEN || '').trim();
  if (fromEnv) return fromEnv;
  if (KEYCHAIN_SERVICE && process.platform === 'darwin') {
    try {
      const account = os.userInfo().username;
      const secret = execFileSync(
        'security',
        ['find-generic-password', '-a', account, '-s', KEYCHAIN_SERVICE, '-w'],
        { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] },
      ).trim();
      if (secret) return secret;
    } catch {
      // Keychain entry not found
    }
  }
  return '';
}

const TOKEN = loadBridgeToken();
if (!TOKEN) {
  console.error('[AETHER Mac Bridge] Missing AETHER_BRIDGE_TOKEN (and no macOS Keychain secret found).');
  console.error('Open AETHER > Mac Control, click Pair This Mac, and copy the 1-line Terminal command.');
  process.exit(1);
}

const TOKEN_HASH = crypto.createHash('sha256').update(TOKEN, 'utf8').digest();

function verifyBearer(authHeader) {
  if (!authHeader || !authHeader.startsWith('Bearer ')) return false;
  const candidate = authHeader.slice('Bearer '.length).trim();
  if (!candidate || candidate.length > 256) return false;
  const candidateHash = crypto.createHash('sha256').update(candidate, 'utf8').digest();
  return candidateHash.length === TOKEN_HASH.length && crypto.timingSafeEqual(candidateHash, TOKEN_HASH);
}

if (process.platform !== 'darwin') {
  console.warn('[AETHER Mac Bridge] Warning: Designed for macOS (darwin). Detected:', process.platform);
}

const APP_NAME_REGEX = /^[A-Za-z0-9 ._+&()-]{1,64}$/;
const ALLOWED_SCHEMES = new Set([
  'https:', 'http:', 'mailto:', 'sms:', 'whatsapp:', 'slack:',
  'facetime:', 'spotify:', 'vscode:', 'obsidian:', 'shortcuts:', 'notes:', 'discord:', 'tg:',
]);
const QUICK_SWITCH_APPS = new Set(['Slack', 'Discord', 'Telegram', 'Notion', 'Microsoft Teams']);
const SUPPORTED_BROWSERS = new Set(['Google Chrome', 'Safari', 'Arc', 'Brave Browser', 'Microsoft Edge', 'Firefox']);

const UNSUPPORTED_INBOX_APPS = [
  { app: 'WhatsApp', reason: 'WhatsApp Desktop does not expose incoming message history via macOS AppleScript or a public local API. Opening WhatsApp and sending confirmed replies are supported.' },
  { app: 'Slack', reason: 'Slack Desktop requires a workspace OAuth Bot/User token for incoming message events; local macOS automation only supports opening Slack and drafting/sending confirmed replies.' },
  { app: 'Discord', reason: 'Discord Desktop does not expose incoming messages to local macOS automation. Opening Discord and confirmed replies are supported.' },
  { app: 'Telegram', reason: 'Telegram Desktop is sandboxed on macOS and does not expose incoming chats to AppleScript. Opening Telegram and confirmed replies are supported.' },
];

function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

function validateAppName(name) {
  const cleaned = String(name || '').trim().replace(/\\.app$/i, '');
  if (!cleaned || cleaned.startsWith('-') || cleaned.includes('/') || cleaned.includes('..') || !APP_NAME_REGEX.test(cleaned)) {
    throw new Error('Blocked invalid macOS application name.');
  }
  return cleaned;
}

function copyToClipboard(text) {
  return new Promise((resolve, reject) => {
    const child = spawn('pbcopy', [], { stdio: ['pipe', 'ignore', 'pipe'] });
    let errText = '';
    child.stderr.on('data', (chunk) => { errText += chunk.toString(); });
    child.on('error', reject);
    child.on('close', (code) => {
      if (code === 0) resolve();
      else reject(new Error(errText || 'pbcopy failed with code ' + code));
    });
    child.stdin.end(String(text));
  });
}

async function runAppleScript(script, argv = [], timeoutMs = 15_000) {
  const args = ['-e', script];
  if (argv.length > 0) {
    args.push('--', ...argv.map((a) => String(a)));
  }
  const { stdout } = await execFileAsync('osascript', args, { timeout: timeoutMs });
  return stdout.trim();
}

async function runJxa(script, argv = [], timeoutMs = 16_000) {
  const args = ['-l', 'JavaScript', '-e', script];
  if (argv.length > 0) {
    args.push('--', ...argv.map((a) => String(a)));
  }
  const { stdout } = await execFileAsync('osascript', args, { timeout: timeoutMs });
  const trimmed = stdout.trim();
  if (!trimmed) return {};
  return JSON.parse(trimmed);
}

// Strict in-memory duplicate-send lock (prevents re-sending the same approved WhatsApp message)
const sentWhatsAppIds = new Set();

function normalizeWhatsAppText(str) {
  return String(str || '').replace(/\\r\\n/g, '\\n').replace(/\\r/g, '\\n').trim();
}

function buildWhatsAppReport(fields) {
  return {
    outcome: fields.outcome,
    recipientRequested: fields.recipientRequested,
    recipientVerified: fields.recipientVerified || undefined,
    recipientMatchConfirmed: Boolean(fields.recipientMatchConfirmed),
    messageExact: fields.messageExact,
    inputFieldFound: Boolean(fields.inputFieldFound),
    inputVerified: Boolean(fields.inputVerified),
    sendTriggered: Boolean(fields.sendTriggered),
    outgoingMessageFound: Boolean(fields.outgoingMessageFound),
    tickStatus: fields.tickStatus || 'none',
    verificationAvailable: Boolean(fields.verificationAvailable),
    verificationNote: fields.verificationNote || '',
    failureReason: fields.failureReason || undefined,
    sendId: fields.sendId || undefined,
    checkedAt: new Date().toISOString(),
    steps: fields.steps || [],
  };
}

async function inspectWhatsAppWindow(expectedRecipient, expectedMessage) {
  const jxa = [
    'function run(argv) {',
    '  var expectedRecipient = String(argv[0] || "").trim();',
    '  var expectedMessage = String(argv[1] || "").replace(/\\r\\n/g, "\\n").replace(/\\r/g, "\\n").trim();',
    '  var se = Application("System Events");',
    '  var result = {',
    '    windowFound: false,',
    '    accessibilityDenied: false,',
    '    headerCandidates: [],',
    '    recipientVerified: "",',
    '    recipientMatchConfirmed: false,',
    '    inputFieldFound: false,',
    '    inputFieldValue: "",',
    '    sendButtonFound: false,',
    '    outgoingMessageFound: false,',
    '    tickStatus: "unavailable",',
    '    tickEvidence: "",',
    '    error: ""',
    '  };',
    '  try {',
    '    if (!se.processes.byName("WhatsApp").exists()) {',
    '      result.error = "WhatsApp process is not running.";',
    '      return JSON.stringify(result);',
    '    }',
    '    var proc = se.processes.byName("WhatsApp");',
    '    if (proc.windows.length === 0) {',
    '      result.error = "WhatsApp has no open window.";',
    '      return JSON.stringify(result);',
    '    }',
    '    var win = proc.windows[0];',
    '    result.windowFound = true;',
    '    var winPos = [0, 0];',
    '    var winSize = [1200, 800];',
    '    try { winPos = win.position(); winSize = win.size(); } catch (e) {}',
    '    var winX = winPos[0] || 0;',
    '    var winY = winPos[1] || 0;',
    '    var winW = winSize[0] || 1200;',
    '    var winH = winSize[1] || 800;',
    '',
    '    var visited = 0;',
    '    var MAX_NODES = 520;',
    '    var MAX_DEPTH = 13;',
    '    var inputCandidates = [];',
    '    var chatTexts = [];',
    '    var headerTexts = [];',
    '',
    '    function safeProp(el, fn) {',
    '      try { var v = fn(el); return v === null || v === undefined ? "" : String(v); } catch (e) { return ""; }',
    '    }',
    '    function safeArr(el, fn) {',
    '      try { var v = fn(el); return Array.isArray(v) ? v : null; } catch (e) { return null; }',
    '    }',
    '    function walk(el, depth, siblingTexts) {',
    '      if (visited >= MAX_NODES || depth > MAX_DEPTH) return;',
    '      visited++;',
    '      var role = safeProp(el, function(x) { return x.role(); });',
    '      var subrole = safeProp(el, function(x) { return x.subrole(); });',
    '      var desc = safeProp(el, function(x) { return x.description(); });',
    '      var title = safeProp(el, function(x) { return x.title(); });',
    '      var name = safeProp(el, function(x) { return x.name(); });',
    '      var help = safeProp(el, function(x) { return x.help(); });',
    '      var val = "";',
    '      if (role === "AXTextArea" || role === "AXTextField" || role === "AXStaticText") {',
    '        val = safeProp(el, function(x) { return x.value(); });',
    '      }',
    '      var pos = safeArr(el, function(x) { return x.position(); });',
    '      var sz = safeArr(el, function(x) { return x.size(); });',
    '      var x = pos ? pos[0] : -1;',
    '      var y = pos ? pos[1] : -1;',
    '      var w = sz ? sz[0] : 0;',
    '      var h = sz ? sz[1] : 0;',
    '      var labelCombo = (desc + " " + title + " " + name + " " + help).trim();',
    '',
    '      if ((role === "AXTextArea" || role === "AXTextField") && subrole !== "AXSearchField") {',
    '        var isSearch = /search/i.test(labelCombo);',
    '        if (!isSearch) {',
    '          var score = 0;',
    '          if (/message|type|write|compose/i.test(labelCombo)) score += 6;',
    '          if (role === "AXTextArea") score += 3;',
    '          if (y >= winY + winH * 0.62) score += 4;',
    '          if (x >= winX + winW * 0.22) score += 3;',
    '          inputCandidates.push({ score: score, value: val, y: y, x: x });',
    '        }',
    '      }',
    '',
    '      if (role === "AXButton" && /^send\\b/i.test(labelCombo) && y >= winY + winH * 0.62) {',
    '        result.sendButtonFound = true;',
    '      }',
    '',
    '      if ((role === "AXStaticText" || role === "AXButton" || role === "AXHeading") && x >= winX + winW * 0.24 && y >= winY && y <= winY + 135) {',
    '        var hText = (val || title || name || desc).trim();',
    '        if (hText && hText.length <= 90 && !/^(search|chats|calls|status|settings|archive|new chat)$/i.test(hText)) {',
    '          headerTexts.push(hText);',
    '        }',
    '      }',
    '',
    '      if (x >= winX + winW * 0.22 && y >= winY + 110 && y <= winY + winH * 0.9) {',
    '        var cellText = (val || desc || title || name).trim();',
    '        if (cellText) {',
    '          chatTexts.push({ role: role, text: cellText, desc: labelCombo, y: y, x: x, siblings: siblingTexts });',
    '        }',
    '      }',
    '',
    '      var children = [];',
    '      try { children = el.uiElements(); } catch (e) { children = []; }',
    '      if (children && children.length > 0) {',
    '        var localLabels = [];',
    '        for (var k = 0; k < Math.min(children.length, 24); k++) {',
    '          var c = children[k];',
    '          var cDesc = safeProp(c, function(z) { return z.description(); });',
    '          var cTitle = safeProp(c, function(z) { return z.title(); });',
    '          var cName = safeProp(c, function(z) { return z.name(); });',
    '          var cHelp = safeProp(c, function(z) { return z.help(); });',
    '          var comb = (cDesc + " " + cTitle + " " + cName + " " + cHelp).trim();',
    '          if (comb) localLabels.push(comb);',
    '        }',
    '        for (var i = 0; i < children.length; i++) {',
    '          if (visited >= MAX_NODES) break;',
    '          walk(children[i], depth + 1, localLabels);',
    '        }',
    '      }',
    '    }',
    '',
    '    walk(win, 0, []);',
    '',
    '    // Best message input field',
    '    if (inputCandidates.length > 0) {',
    '      inputCandidates.sort(function(a, b) { return b.score - a.score || b.y - a.y; });',
    '      result.inputFieldFound = true;',
    '      result.inputFieldValue = String(inputCandidates[0].value || "");',
    '    }',
    '',
    '    // Deduplicate conversation header candidates & verify recipient',
    '    var seenH = {};',
    '    for (var hi = 0; hi < headerTexts.length; hi++) {',
    '      var ht = headerTexts[hi];',
    '      if (!seenH[ht]) { seenH[ht] = true; result.headerCandidates.push(ht); }',
    '    }',
    '    if (result.headerCandidates.length > 0) {',
    '      result.recipientVerified = result.headerCandidates[0];',
    '    }',
    '    if (expectedRecipient) {',
    '      var expLower = expectedRecipient.toLowerCase();',
    '      var expDigits = expectedRecipient.replace(/[^0-9]/g, "");',
    '      for (var ci = 0; ci < result.headerCandidates.length; ci++) {',
    '        var cand = result.headerCandidates[ci];',
    '        var candLower = cand.toLowerCase();',
    '        var candDigits = cand.replace(/[^0-9]/g, "");',
    '        var nameMatch = candLower === expLower || candLower.indexOf(expLower) !== -1 || expLower.indexOf(candLower) !== -1;',
    '        var phoneMatch = expDigits.length >= 7 && candDigits.length >= 7 && (candDigits.indexOf(expDigits) !== -1 || expDigits.indexOf(candDigits) !== -1);',
    '        if (nameMatch || phoneMatch) {',
    '          result.recipientVerified = cand;',
    '          result.recipientMatchConfirmed = true;',
    '          break;',
    '        }',
    '      }',
    '    }',
    '',
    '    // Independent post-send outgoing message & tick status inspection',
    '    if (expectedMessage) {',
    '      var needle = expectedMessage.slice(0, 80).toLowerCase();',
    '      var matchedCells = [];',
    '      for (var mi = 0; mi < chatTexts.length; mi++) {',
    '        var item = chatTexts[mi];',
    '        var normCell = item.text.replace(/\\r\\n/g, "\\n").replace(/\\r/g, "\\n").trim().toLowerCase();',
    '        if (normCell.indexOf(needle) !== -1) {',
    '          matchedCells.push(item);',
    '        }',
    '      }',
    '      if (matchedCells.length > 0) {',
    '        matchedCells.sort(function(a, b) { return b.y - a.y; });',
    '        var latest = matchedCells[0];',
    '        result.outgoingMessageFound = true;',
    '        // Strip message text itself before inspecting accessibility status labels so message content never spoofs status',
    '        var statusPool = [];',
    '        var ownLabel = latest.desc.replace(expectedMessage, "").trim();',
    '        if (ownLabel) statusPool.push(ownLabel);',
    '        for (var si = 0; si < latest.siblings.length; si++) {',
    '          var sib = String(latest.siblings[si] || "").replace(expectedMessage, "").trim();',
    '          if (sib) statusPool.push(sib);',
    '        }',
    '        for (var ni = 0; ni < chatTexts.length; ni++) {',
    '          var near = chatTexts[ni];',
    '          if (Math.abs(near.y - latest.y) <= 44 && near.text.toLowerCase().indexOf(needle) === -1) {',
    '            if (near.desc) statusPool.push(near.desc);',
    '          }',
    '        }',
    '        var combinedStatus = statusPool.join(" | ");',
    '        if (/\\b(read|seen)\\b|blue\\s*(tick|check)/i.test(combinedStatus)) {',
    '          result.tickStatus = "blue_ticks_read";',
    '          result.tickEvidence = combinedStatus.slice(0, 180);',
    '        } else if (/\\bdelivered\\b|double\\s*(tick|check)|two\\s*(tick|check)/i.test(combinedStatus)) {',
    '          result.tickStatus = "two_ticks_delivered";',
    '          result.tickEvidence = combinedStatus.slice(0, 180);',
    '        } else if (/\\bsent\\b|single\\s*(tick|check)|one\\s*(tick|check)/i.test(combinedStatus)) {',
    '          result.tickStatus = "one_tick_sent";',
    '          result.tickEvidence = combinedStatus.slice(0, 180);',
    '        } else if (/\\b(pending|sending|waiting|clock)\\b/i.test(combinedStatus)) {',
    '          result.tickStatus = "clock_pending";',
    '          result.tickEvidence = combinedStatus.slice(0, 180);',
    '        } else {',
    '          result.tickStatus = "unavailable";',
    '        }',
    '      }',
    '    }',
    '  } catch (err) {',
    '    var emsg = String(err);',
    '    if (emsg.indexOf("1719") !== -1 || emsg.indexOf("25211") !== -1 || /assistive|accessibility|not allowed/i.test(emsg)) {',
    '      result.accessibilityDenied = true;',
    '    }',
    '    result.error = emsg;',
    '  }',
    '  return JSON.stringify(result);',
    '}',
  ].join('\\n');

  try {
    const parsed = await runJxa(jxa, [expectedRecipient || '', expectedMessage || ''], 16_000);
    if (parsed.accessibilityDenied) {
      permissionState.accessibility = 'denied';
    } else if (parsed.windowFound) {
      permissionState.accessibility = 'granted';
    }
    return parsed;
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    const denied = msg.includes('1719') || msg.includes('25211') || /assistive|accessibility|not allowed/i.test(msg);
    if (denied) permissionState.accessibility = 'denied';
    return {
      windowFound: false,
      accessibilityDenied: denied,
      headerCandidates: [],
      recipientVerified: '',
      recipientMatchConfirmed: false,
      inputFieldFound: false,
      inputFieldValue: '',
      sendButtonFound: false,
      outgoingMessageFound: false,
      tickStatus: 'unavailable',
      tickEvidence: '',
      error: msg,
    };
  }
}

async function focusWhatsAppComposerAndVerify(expectedMessage) {
  await copyToClipboard(expectedMessage);
  const jxa = [
    'function run(argv) {',
    '  var se = Application("System Events");',
    '  var res = { focused: false, inputFieldFound: false, valueAfterPaste: "", accessibilityDenied: false, error: "" };',
    '  try {',
    '    var wa = Application("WhatsApp");',
    '    wa.activate();',
    '    delay(0.35);',
    '    var proc = se.processes.byName("WhatsApp");',
    '    if (!proc.exists() || proc.windows.length === 0) {',
    '      res.error = "WhatsApp window is not open.";',
    '      return JSON.stringify(res);',
    '    }',
    '    var win = proc.windows[0];',
    '    var winPos = [0, 0]; var winSize = [1200, 800];',
    '    try { winPos = win.position(); winSize = win.size(); } catch (e) {}',
    '    var winX = winPos[0] || 0; var winY = winPos[1] || 0;',
    '    var winW = winSize[0] || 1200; var winH = winSize[1] || 800;',
    '    var visited = 0; var candidates = [];',
    '    function safeProp(el, fn) { try { var v = fn(el); return v === null || v === undefined ? "" : String(v); } catch (e) { return ""; } }',
    '    function safeArr(el, fn) { try { var v = fn(el); return Array.isArray(v) ? v : null; } catch (e) { return null; } }',
    '    function findInputs(el, depth) {',
    '      if (visited >= 480 || depth > 13) return;',
    '      visited++;',
    '      var role = safeProp(el, function(x) { return x.role(); });',
    '      var subrole = safeProp(el, function(x) { return x.subrole(); });',
    '      var desc = safeProp(el, function(x) { return x.description(); });',
    '      var title = safeProp(el, function(x) { return x.title(); });',
    '      var name = safeProp(el, function(x) { return x.name(); });',
    '      var help = safeProp(el, function(x) { return x.help(); });',
    '      var combo = (desc + " " + title + " " + name + " " + help).trim();',
    '      var pos = safeArr(el, function(x) { return x.position(); });',
    '      var x = pos ? pos[0] : -1; var y = pos ? pos[1] : -1;',
    '      if ((role === "AXTextArea" || role === "AXTextField") && subrole !== "AXSearchField" && !/search/i.test(combo)) {',
    '        var score = 0;',
    '        if (/message|type|write|compose/i.test(combo)) score += 6;',
    '        if (role === "AXTextArea") score += 3;',
    '        if (y >= winY + winH * 0.62) score += 4;',
    '        if (x >= winX + winW * 0.22) score += 3;',
    '        candidates.push({ el: el, score: score, y: y });',
    '      }',
    '      var children = [];',
    '      try { children = el.uiElements(); } catch (e) { children = []; }',
    '      for (var i = 0; i < children.length; i++) {',
    '        if (visited >= 480) break;',
    '        findInputs(children[i], depth + 1);',
    '      }',
    '    }',
    '    findInputs(win, 0);',
    '    if (candidates.length === 0) {',
    '      res.error = "WhatsApp message input field was not found in the active window.";',
    '      return JSON.stringify(res);',
    '    }',
    '    candidates.sort(function(a, b) { return b.score - a.score || b.y - a.y; });',
    '    var field = candidates[0].el;',
    '    res.inputFieldFound = true;',
    '    try { field.actions.byName("AXPress").perform(); } catch (e) {}',
    '    try { field.focused = true; } catch (e) {}',
    '    delay(0.2);',
    '    res.focused = true;',
    '    se.keystroke("a", { using: "command down" });',
    '    delay(0.12);',
    '    se.keystroke("v", { using: "command down" });',
    '    delay(0.35);',
    '    try { res.valueAfterPaste = String(field.value() || ""); } catch (e) { res.valueAfterPaste = ""; }',
    '  } catch (err) {',
    '    var emsg = String(err);',
    '    if (emsg.indexOf("1719") !== -1 || emsg.indexOf("25211") !== -1 || /assistive|accessibility|not allowed/i.test(emsg)) {',
    '      res.accessibilityDenied = true;',
    '    }',
    '    res.error = emsg;',
    '  }',
    '  return JSON.stringify(res);',
    '}',
  ].join('\\n');

  try {
    const out = await runJxa(jxa, [], 15_000);
    if (out.accessibilityDenied) permissionState.accessibility = 'denied';
    else if (out.inputFieldFound) permissionState.accessibility = 'granted';
    return out;
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    const denied = msg.includes('1719') || msg.includes('25211') || /assistive|accessibility|not allowed/i.test(msg);
    if (denied) permissionState.accessibility = 'denied';
    return { focused: false, inputFieldFound: false, valueAfterPaste: '', accessibilityDenied: denied, error: msg };
  }
}

async function activateWhatsAppSendButton() {
  const jxa = [
    'function run() {',
    '  var se = Application("System Events");',
    '  var res = { sendTriggered: false, method: "", accessibilityDenied: false, error: "" };',
    '  try {',
    '    var wa = Application("WhatsApp");',
    '    wa.activate();',
    '    delay(0.3);',
    '    var proc = se.processes.byName("WhatsApp");',
    '    if (!proc.exists() || proc.windows.length === 0) {',
    '      res.error = "WhatsApp window is not open.";',
    '      return JSON.stringify(res);',
    '    }',
    '    var win = proc.windows[0];',
    '    var winPos = [0, 0]; var winSize = [1200, 800];',
    '    try { winPos = win.position(); winSize = win.size(); } catch (e) {}',
    '    var winX = winPos[0] || 0; var winY = winPos[1] || 0;',
    '    var winW = winSize[0] || 1200; var winH = winSize[1] || 800;',
    '    var visited = 0; var sendBtn = null; var inputField = null; var inputBestScore = -1;',
    '    function safeProp(el, fn) { try { var v = fn(el); return v === null || v === undefined ? "" : String(v); } catch (e) { return ""; } }',
    '    function safeArr(el, fn) { try { var v = fn(el); return Array.isArray(v) ? v : null; } catch (e) { return null; } }',
    '    function scan(el, depth) {',
    '      if (visited >= 480 || depth > 13) return;',
    '      visited++;',
    '      var role = safeProp(el, function(x) { return x.role(); });',
    '      var subrole = safeProp(el, function(x) { return x.subrole(); });',
    '      var desc = safeProp(el, function(x) { return x.description(); });',
    '      var title = safeProp(el, function(x) { return x.title(); });',
    '      var name = safeProp(el, function(x) { return x.name(); });',
    '      var help = safeProp(el, function(x) { return x.help(); });',
    '      var combo = (desc + " " + title + " " + name + " " + help).trim();',
    '      var pos = safeArr(el, function(x) { return x.position(); });',
    '      var x = pos ? pos[0] : -1; var y = pos ? pos[1] : -1;',
    '      if (!sendBtn && role === "AXButton" && /^send\\b/i.test(combo) && y >= winY + winH * 0.62) {',
    '        sendBtn = el;',
    '      }',
    '      if ((role === "AXTextArea" || role === "AXTextField") && subrole !== "AXSearchField" && !/search/i.test(combo)) {',
    '        var score = (/message|type|write|compose/i.test(combo) ? 6 : 0) + (role === "AXTextArea" ? 3 : 0) + (y >= winY + winH * 0.62 ? 4 : 0) + (x >= winX + winW * 0.22 ? 3 : 0);',
    '        if (score > inputBestScore) { inputBestScore = score; inputField = el; }',
    '      }',
    '      var children = [];',
    '      try { children = el.uiElements(); } catch (e) { children = []; }',
    '      for (var i = 0; i < children.length; i++) {',
    '        if (visited >= 480) break;',
    '        scan(children[i], depth + 1);',
    '      }',
    '    }',
    '    scan(win, 0);',
    '    if (sendBtn) {',
    '      try { sendBtn.actions.byName("AXPress").perform(); res.sendTriggered = true; res.method = "send_button"; }',
    '      catch (e) { sendBtn.click(); res.sendTriggered = true; res.method = "send_button_click"; }',
    '    } else if (inputField) {',
    '      try { inputField.focused = true; } catch (e) {}',
    '      delay(0.15);',
    '      se.keyCode(36);',
    '      res.sendTriggered = true;',
    '      res.method = "composer_return_key";',
    '    } else {',
    '      res.error = "Neither the WhatsApp Send button nor the message input field could be activated.";',
    '    }',
    '  } catch (err) {',
    '    var emsg = String(err);',
    '    if (emsg.indexOf("1719") !== -1 || emsg.indexOf("25211") !== -1 || /assistive|accessibility|not allowed/i.test(emsg)) {',
    '      res.accessibilityDenied = true;',
    '    }',
    '    res.error = emsg;',
    '  }',
    '  return JSON.stringify(res);',
    '}',
  ].join('\\n');

  try {
    const out = await runJxa(jxa, [], 14_000);
    if (out.accessibilityDenied) permissionState.accessibility = 'denied';
    else if (out.sendTriggered) permissionState.accessibility = 'granted';
    return out;
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    const denied = msg.includes('1719') || msg.includes('25211') || /assistive|accessibility|not allowed/i.test(msg);
    if (denied) permissionState.accessibility = 'denied';
    return { sendTriggered: false, method: '', accessibilityDenied: denied, error: msg };
  }
}

async function executeWhatsAppPrepare(payload) {
  const recipient = String(payload.recipient || '').trim();
  const message = normalizeWhatsAppText(payload.message || '');
  const sendId = String(payload.sendId || '');
  if (!recipient) throw new Error('WhatsApp contact name or phone number is required.');
  if (!message) throw new Error('WhatsApp message text is required.');

  const digitsOnly = recipient.replace(/[^\\d]/g, '');
  const looksLikePhone = /^\\+?[\\d\\s().-]{7,20}$/.test(recipient) && digitsOnly.length >= 7;

  // STEP 1 — CONTACT IDENTIFICATION (Open WhatsApp, search exact contact, open conversation)
  if (looksLikePhone) {
    await execFileAsync('open', [\`whatsapp://send?phone=\${digitsOnly}\`], { timeout: 10_000 });
    await sleep(1200);
  } else {
    await execFileAsync('open', ['-a', 'WhatsApp'], { timeout: 10_000 });
    await sleep(900);
    try {
      await copyToClipboard(recipient);
      await runAppleScript([
        'tell application "WhatsApp" to activate',
        'delay 0.35',
        'tell application "System Events"',
        '  keystroke "f" using command down',
        '  delay 0.28',
        '  keystroke "a" using command down',
        '  keystroke "v" using command down',
        '  delay 0.75',
        '  key code 125',
        '  delay 0.22',
        '  key code 36',
        'end tell',
      ].join('\\n'));
      await sleep(650);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      if (msg.includes('1002') || /assistive|accessibility|not allowed/i.test(msg)) {
        permissionState.accessibility = 'denied';
        const report = buildWhatsAppReport({
          outcome: 'MESSAGE FAILED',
          recipientRequested: recipient,
          recipientMatchConfirmed: false,
          messageExact: message,
          inputFieldFound: false,
          inputVerified: false,
          sendTriggered: false,
          outgoingMessageFound: false,
          tickStatus: 'none',
          verificationAvailable: false,
          verificationNote: 'macOS Accessibility permission is denied.',
          failureReason: 'Enable Terminal (or node) in System Settings > Privacy & Security > Accessibility so AETHER can search WhatsApp contacts and verify the message input field.',
          sendId,
          steps: [
            { step: 1, label: 'Contact Identification', status: 'failed', detail: 'Accessibility permission denied while searching WhatsApp.' },
            { step: 2, label: 'Message Input & Verification', status: 'failed', detail: 'Cannot interact with input field without Accessibility permission.' },
            { step: 3, label: 'User Confirmation', status: 'failed', detail: 'Blocked until message is typed and verified.' },
          ],
        });
        return { ok: false, output: 'MESSAGE FAILED — ' + report.failureReason, deliveryNote: report.failureReason, whatsappReport: report };
      }
      throw err;
    }
  }

  // Inspect active conversation header to verify recipient identity
  const preInspect = await inspectWhatsAppWindow(recipient, '');
  if (preInspect.accessibilityDenied) {
    const reason = 'macOS Accessibility permission is required to inspect WhatsApp chats and verify the message input field. Enable Terminal (or node) under System Settings > Privacy & Security > Accessibility.';
    const report = buildWhatsAppReport({
      outcome: 'MESSAGE FAILED',
      recipientRequested: recipient,
      recipientMatchConfirmed: false,
      messageExact: message,
      inputFieldFound: false,
      inputVerified: false,
      sendTriggered: false,
      outgoingMessageFound: false,
      tickStatus: 'none',
      verificationAvailable: false,
      verificationNote: 'Accessibility inspection unavailable (permission denied).',
      failureReason: reason,
      sendId,
      steps: [
        { step: 1, label: 'Contact Identification', status: 'failed', detail: reason },
        { step: 2, label: 'Message Input & Verification', status: 'failed', detail: 'Cannot access WhatsApp input field without Accessibility permission.' },
        { step: 3, label: 'User Confirmation', status: 'failed', detail: 'Aborted — message was NOT typed or sent.' },
      ],
    });
    return { ok: false, output: 'MESSAGE FAILED — ' + reason, deliveryNote: reason, whatsappReport: report };
  }

  if (!preInspect.windowFound) {
    const reason = preInspect.error || 'WhatsApp window could not be detected on screen.';
    const report = buildWhatsAppReport({
      outcome: 'MESSAGE FAILED',
      recipientRequested: recipient,
      recipientMatchConfirmed: false,
      messageExact: message,
      inputFieldFound: false,
      inputVerified: false,
      sendTriggered: false,
      outgoingMessageFound: false,
      tickStatus: 'none',
      verificationAvailable: false,
      verificationNote: reason,
      failureReason: reason,
      sendId,
      steps: [
        { step: 1, label: 'Contact Identification', status: 'failed', detail: reason },
        { step: 2, label: 'Message Input & Verification', status: 'failed', detail: 'Skipped because WhatsApp window was not open.' },
        { step: 3, label: 'User Confirmation', status: 'failed', detail: 'Aborted.' },
      ],
    });
    return { ok: false, output: 'MESSAGE FAILED — ' + reason, deliveryNote: reason, whatsappReport: report };
  }

  // STEP 2 — MESSAGE INPUT (Locate actual input field, click inside, paste exact message, read back & verify)
  const typeRes = await focusWhatsAppComposerAndVerify(message);
  const verifiedText = normalizeWhatsAppText(typeRes.valueAfterPaste);
  const exactInputMatch = Boolean(typeRes.inputFieldFound) && (verifiedText === message || (verifiedText.length > 0 && verifiedText.includes(message)));

  if (!typeRes.inputFieldFound || !exactInputMatch) {
    const reason = !typeRes.inputFieldFound
      ? (typeRes.error || 'Could not locate the WhatsApp message input field. Ensure the conversation is open and WhatsApp is unlocked.')
      : \`Typed message could not be verified inside WhatsApp input field (read back: "\${verifiedText.slice(0, 60)}").\`;
    const report = buildWhatsAppReport({
      outcome: 'MESSAGE FAILED',
      recipientRequested: recipient,
      recipientVerified: preInspect.recipientVerified || undefined,
      recipientMatchConfirmed: Boolean(preInspect.recipientMatchConfirmed),
      messageExact: message,
      inputFieldFound: Boolean(typeRes.inputFieldFound),
      inputVerified: false,
      sendTriggered: false,
      outgoingMessageFound: false,
      tickStatus: 'none',
      verificationAvailable: true,
      verificationNote: reason,
      failureReason: reason,
      sendId,
      steps: [
        {
          step: 1,
          label: 'Contact Identification',
          status: preInspect.recipientMatchConfirmed ? 'done' : 'unavailable',
          detail: preInspect.recipientMatchConfirmed
            ? \`Verified active WhatsApp chat: \${preInspect.recipientVerified}\`
            : preInspect.recipientVerified
              ? \`Opened chat header "\${preInspect.recipientVerified}" (did not exactly match "\${recipient}").\`
              : 'Opened WhatsApp conversation (header text not exposed by Accessibility).',
        },
        { step: 2, label: 'Message Input & Verification', status: 'failed', detail: reason },
        { step: 3, label: 'User Confirmation', status: 'failed', detail: 'Not queued for sending because input verification failed.' },
      ],
    });
    return { ok: false, output: 'MESSAGE FAILED — ' + reason, deliveryNote: reason, whatsappReport: report };
  }

  // Verified in input field, NOT sent yet! Proceed to Step 3 confirmation.
  const recipientNote = preInspect.recipientMatchConfirmed
    ? \`Verified WhatsApp chat header matches "\${preInspect.recipientVerified}".\`
    : preInspect.recipientVerified
      ? \`Warning: Active WhatsApp header shows "\${preInspect.recipientVerified}" (requested "\${recipient}") — double-check the open chat before approving!\`
      : \`Opened WhatsApp for "\${recipient}" (header identity text not exposed — verify the open chat in WhatsApp before approving).\`;

  const report = buildWhatsAppReport({
    outcome: 'MESSAGE TYPED — NOT SENT',
    recipientRequested: recipient,
    recipientVerified: preInspect.recipientVerified || undefined,
    recipientMatchConfirmed: Boolean(preInspect.recipientMatchConfirmed),
    messageExact: message,
    inputFieldFound: true,
    inputVerified: true,
    sendTriggered: false,
    outgoingMessageFound: false,
    tickStatus: 'none',
    verificationAvailable: true,
    verificationNote: 'Complete message verified inside WhatsApp input field. Waiting for your explicit approval before sending.',
    sendId,
    steps: [
      {
        step: 1,
        label: 'Contact Identification',
        status: preInspect.recipientMatchConfirmed ? 'done' : 'unavailable',
        detail: recipientNote,
      },
      {
        step: 2,
        label: 'Message Input & Verification',
        status: 'done',
        detail: 'Located WhatsApp message input field, entered exact message, and confirmed complete text is present in the field.',
      },
      {
        step: 3,
        label: 'User Confirmation',
        status: 'waiting',
        detail: 'Awaiting your explicit approval before pressing Send.',
      },
      { step: 4, label: 'Send Action', status: 'waiting', detail: 'Not triggered yet.' },
      { step: 5, label: 'Independent Verification', status: 'waiting', detail: 'Runs immediately after approved Send.' },
      { step: 6, label: 'Honest Outcome Report', status: 'done', detail: 'MESSAGE TYPED — NOT SENT' },
    ],
  });

  return {
    ok: true,
    output: \`MESSAGE TYPED — NOT SENT. Verified exact message in WhatsApp input field for \${preInspect.recipientVerified || recipient}. Waiting for your confirmation before sending.\`,
    deliveryNote: 'MESSAGE TYPED — NOT SENT (awaiting explicit confirmation).',
    whatsappReport: report,
  };
}

function classifyPostSendReport(recipient, message, sendId, sendTriggered, sendMethod, postInspect) {
  const inputStillText = normalizeWhatsAppText(postInspect.inputFieldValue);
  const stillInInput = Boolean(postInspect.inputFieldFound) && inputStillText.length > 0 && (inputStillText === message || inputStillText.includes(message));

  // If the text is still sitting in the composer AND not found in the outgoing chat pane, it was NOT sent!
  if (stillInInput && !postInspect.outgoingMessageFound) {
    const note = 'Message is still sitting in the WhatsApp input field and did not appear as an outgoing message. Do NOT re-send automatically — check WhatsApp directly.';
    return buildWhatsAppReport({
      outcome: 'MESSAGE TYPED — NOT SENT',
      recipientRequested: recipient,
      recipientVerified: postInspect.recipientVerified || undefined,
      recipientMatchConfirmed: Boolean(postInspect.recipientMatchConfirmed),
      messageExact: message,
      inputFieldFound: true,
      inputVerified: true,
      sendTriggered,
      outgoingMessageFound: false,
      tickStatus: 'none',
      verificationAvailable: true,
      verificationNote: note,
      sendId,
      steps: [
        { step: 1, label: 'Contact Identification', status: postInspect.recipientMatchConfirmed ? 'done' : 'unavailable', detail: postInspect.recipientVerified ? \`Active chat: \${postInspect.recipientVerified}\` : 'Header unreadable.' },
        { step: 2, label: 'Message Input & Verification', status: 'done', detail: 'Message present in input field.' },
        { step: 3, label: 'User Confirmation', status: 'done', detail: 'Approved by operator.' },
        { step: 4, label: 'Send Action', status: sendTriggered ? 'done' : 'failed', detail: sendTriggered ? \`Triggered via \${sendMethod || 'WhatsApp Send'}.\` : 'Send not triggered.' },
        { step: 5, label: 'Independent Verification', status: 'failed', detail: note },
        { step: 6, label: 'Honest Outcome Report', status: 'done', detail: 'MESSAGE TYPED — NOT SENT' },
      ],
    });
  }

  let outcome = 'MESSAGE SENT — DELIVERY NOT CONFIRMED';
  let verificationAvailable = false;
  let verificationNote = '';

  if (postInspect.outgoingMessageFound) {
    if (postInspect.tickStatus === 'blue_ticks_read') {
      outcome = 'MESSAGE READ';
      verificationAvailable = true;
      verificationNote = \`Verified outgoing message in conversation with Read (blue ticks) indicator (\${postInspect.tickEvidence || 'Read'}).\`;
    } else if (postInspect.tickStatus === 'two_ticks_delivered') {
      outcome = 'MESSAGE DELIVERED';
      verificationAvailable = true;
      verificationNote = \`Verified outgoing message in conversation with Delivered (two ticks) indicator (\${postInspect.tickEvidence || 'Delivered'}).\`;
    } else if (postInspect.tickStatus === 'one_tick_sent') {
      outcome = 'MESSAGE SENT — DELIVERY NOT CONFIRMED';
      verificationAvailable = true;
      verificationNote = \`Verified outgoing message in conversation with Sent (one tick) indicator — delivery to recipient device is NOT confirmed yet.\`;
    } else if (postInspect.tickStatus === 'clock_pending') {
      outcome = 'MESSAGE SENT — DELIVERY NOT CONFIRMED';
      verificationAvailable = true;
      verificationNote = \`Verified outgoing message in conversation with Pending (clock) indicator — not yet confirmed by WhatsApp server.\`;
    } else {
      outcome = 'MESSAGE SENT — DELIVERY NOT CONFIRMED';
      verificationAvailable = false;
      verificationNote = 'Verified outgoing message appeared in the conversation, but WhatsApp Desktop did not expose tick delivery/read indicators via macOS Accessibility (verification unavailable — check ticks directly in WhatsApp).';
    }
  } else {
    outcome = 'MESSAGE SENT — DELIVERY NOT CONFIRMED';
    verificationAvailable = false;
    verificationNote = 'WhatsApp input field cleared after Send, but outgoing message bubbles and tick status were not exposed by WhatsApp Desktop Accessibility (independent tick verification unavailable — inspect WhatsApp directly).';
  }

  return buildWhatsAppReport({
    outcome,
    recipientRequested: recipient,
    recipientVerified: postInspect.recipientVerified || undefined,
    recipientMatchConfirmed: Boolean(postInspect.recipientMatchConfirmed),
    messageExact: message,
    inputFieldFound: Boolean(postInspect.inputFieldFound),
    inputVerified: true,
    sendTriggered,
    outgoingMessageFound: Boolean(postInspect.outgoingMessageFound),
    tickStatus: postInspect.tickStatus || 'unavailable',
    verificationAvailable,
    verificationNote,
    sendId,
    steps: [
      { step: 1, label: 'Contact Identification', status: postInspect.recipientMatchConfirmed ? 'done' : 'unavailable', detail: postInspect.recipientVerified ? \`Active chat: \${postInspect.recipientVerified}\` : \`Requested recipient: \${recipient}\` },
      { step: 2, label: 'Message Input & Verification', status: 'done', detail: 'Exact message verified in WhatsApp composer prior to Send.' },
      { step: 3, label: 'User Confirmation', status: 'done', detail: 'Explicitly approved by user.' },
      { step: 4, label: 'Send Action', status: 'done', detail: \`Activated WhatsApp Send (\${sendMethod || 'Send'}).\`.replace(/\\s+\\./, '.') },
      { step: 5, label: 'Independent Verification', status: verificationAvailable ? 'done' : 'unavailable', detail: verificationNote },
      { step: 6, label: 'Honest Outcome Report', status: 'done', detail: outcome },
    ],
  });
}

async function executeWhatsAppSend(payload) {
  const recipient = String(payload.recipient || '').trim();
  const message = normalizeWhatsAppText(payload.message || '');
  const sendId = String(payload.sendId || '').trim();

  if (!recipient || !message) {
    throw new Error('Recipient and message are required for WhatsApp Send.');
  }

  // Strict duplicate-send guard
  if (sendId && sentWhatsAppIds.has(sendId)) {
    const inspectOnly = await inspectWhatsAppWindow(recipient, message);
    const report = classifyPostSendReport(recipient, message, sendId, true, 'already_sent_duplicate_blocked', inspectOnly);
    report.verificationNote = 'Duplicate send prevented (this approved message was already submitted). ' + report.verificationNote;
    return {
      ok: true,
      output: \`\${report.outcome} — \${report.verificationNote}\`,
      deliveryNote: report.verificationNote,
      whatsappReport: report,
    };
  }

  // Activate WhatsApp & re-verify chat header + composer BEFORE pressing Send
  await execFileAsync('open', ['-a', 'WhatsApp'], { timeout: 10_000 });
  await sleep(550);
  let preInspect = await inspectWhatsAppWindow(recipient, message);

  if (preInspect.accessibilityDenied || !preInspect.windowFound) {
    const reason = preInspect.accessibilityDenied
      ? 'macOS Accessibility permission is required before AETHER can verify and send in WhatsApp.'
      : (preInspect.error || 'WhatsApp window is not open.');
    const report = buildWhatsAppReport({
      outcome: 'MESSAGE FAILED',
      recipientRequested: recipient,
      recipientMatchConfirmed: false,
      messageExact: message,
      inputFieldFound: false,
      inputVerified: false,
      sendTriggered: false,
      outgoingMessageFound: false,
      tickStatus: 'none',
      verificationAvailable: false,
      verificationNote: reason,
      failureReason: reason,
      sendId,
      steps: [
        { step: 4, label: 'Send Action', status: 'failed', detail: reason },
        { step: 6, label: 'Honest Outcome Report', status: 'done', detail: 'MESSAGE FAILED' },
      ],
    });
    return { ok: false, output: 'MESSAGE FAILED — ' + reason, deliveryNote: reason, whatsappReport: report };
  }

  // Guard: If the user switched WhatsApp to a completely different contact before confirming, abort!
  if (preInspect.recipientVerified && !preInspect.recipientMatchConfirmed) {
    const reason = \`Safety abort: Active WhatsApp chat header shows "\${preInspect.recipientVerified}" instead of "\${recipient}". Re-prepare the message to avoid sending to the wrong contact.\`;
    const report = buildWhatsAppReport({
      outcome: 'MESSAGE FAILED',
      recipientRequested: recipient,
      recipientVerified: preInspect.recipientVerified,
      recipientMatchConfirmed: false,
      messageExact: message,
      inputFieldFound: Boolean(preInspect.inputFieldFound),
      inputVerified: false,
      sendTriggered: false,
      outgoingMessageFound: false,
      tickStatus: 'none',
      verificationAvailable: true,
      verificationNote: reason,
      failureReason: reason,
      sendId,
      steps: [
        { step: 1, label: 'Contact Identification', status: 'failed', detail: reason },
        { step: 4, label: 'Send Action', status: 'failed', detail: 'Aborted before Send.' },
        { step: 6, label: 'Honest Outcome Report', status: 'done', detail: 'MESSAGE FAILED' },
      ],
    });
    return { ok: false, output: 'MESSAGE FAILED — ' + reason, deliveryNote: reason, whatsappReport: report };
  }

  // If composer doesn't currently hold the exact approved message, check if it was already sent; if not, re-type once ONLY when recipient is verified
  const currentInput = normalizeWhatsAppText(preInspect.inputFieldValue);
  const inputHasExact = Boolean(preInspect.inputFieldFound) && (currentInput === message || (currentInput.length > 0 && currentInput.includes(message)));

  if (!inputHasExact) {
    if (preInspect.outgoingMessageFound) {
      if (sendId) sentWhatsAppIds.add(sendId);
      const report = classifyPostSendReport(recipient, message, sendId, true, 'already_present_in_chat', preInspect);
      report.verificationNote = 'Message already found in outgoing conversation; skipped duplicate send. ' + report.verificationNote;
      return { ok: true, output: \`\${report.outcome} — \${report.verificationNote}\`, deliveryNote: report.verificationNote, whatsappReport: report };
    }
    // User may have edited the message in Step 3 confirmation — re-type into the verified composer and verify readback before Send
    const retype = await focusWhatsAppComposerAndVerify(message);
    const retypedVal = normalizeWhatsAppText(retype.valueAfterPaste);
    if (!retype.inputFieldFound || !(retypedVal === message || retypedVal.includes(message))) {
      const reason = 'Could not verify the approved message in WhatsApp input field before sending. Aborted without sending.';
      const report = buildWhatsAppReport({
        outcome: 'MESSAGE FAILED',
        recipientRequested: recipient,
        recipientVerified: preInspect.recipientVerified || undefined,
        recipientMatchConfirmed: Boolean(preInspect.recipientMatchConfirmed),
        messageExact: message,
        inputFieldFound: Boolean(retype.inputFieldFound),
        inputVerified: false,
        sendTriggered: false,
        outgoingMessageFound: false,
        tickStatus: 'none',
        verificationAvailable: true,
        verificationNote: reason,
        failureReason: reason,
        sendId,
        steps: [
          { step: 2, label: 'Message Input & Verification', status: 'failed', detail: reason },
          { step: 4, label: 'Send Action', status: 'failed', detail: 'Not triggered.' },
          { step: 6, label: 'Honest Outcome Report', status: 'done', detail: 'MESSAGE FAILED' },
        ],
      });
      return { ok: false, output: 'MESSAGE FAILED — ' + reason, deliveryNote: reason, whatsappReport: report };
    }
  }

  // STEP 4 — ACTIVATE SEND (mark idempotency lock immediately so we NEVER double-send)
  if (sendId) sentWhatsAppIds.add(sendId);
  const sendRes = await activateWhatsAppSendButton();
  if (!sendRes.sendTriggered) {
    if (sendId) sentWhatsAppIds.delete(sendId);
    const reason = sendRes.error || 'Could not activate WhatsApp Send button.';
    const report = buildWhatsAppReport({
      outcome: 'MESSAGE TYPED — NOT SENT',
      recipientRequested: recipient,
      recipientVerified: preInspect.recipientVerified || undefined,
      recipientMatchConfirmed: Boolean(preInspect.recipientMatchConfirmed),
      messageExact: message,
      inputFieldFound: true,
      inputVerified: true,
      sendTriggered: false,
      outgoingMessageFound: false,
      tickStatus: 'none',
      verificationAvailable: true,
      verificationNote: reason,
      failureReason: reason,
      sendId,
      steps: [
        { step: 4, label: 'Send Action', status: 'failed', detail: reason },
        { step: 6, label: 'Honest Outcome Report', status: 'done', detail: 'MESSAGE TYPED — NOT SENT' },
      ],
    });
    return { ok: false, output: 'MESSAGE TYPED — NOT SENT — ' + reason, deliveryNote: reason, whatsappReport: report };
  }

  // STEP 5 — INDEPENDENT VERIFICATION (wait briefly, then inspect conversation + ticks)
  await sleep(1650);
  const postInspect = await inspectWhatsAppWindow(recipient, message);
  const report = classifyPostSendReport(recipient, message, sendId, true, sendRes.method, postInspect);

  return {
    ok: report.outcome !== 'MESSAGE FAILED',
    output: \`\${report.outcome}. \${report.verificationNote}\`,
    deliveryNote: report.verificationNote,
    whatsappReport: report,
  };
}

async function executeWhatsAppVerify(payload) {
  const recipient = String(payload.recipient || '').trim();
  const message = normalizeWhatsAppText(payload.message || '');
  const sendId = String(payload.sendId || '').trim();

  await execFileAsync('open', ['-a', 'WhatsApp'], { timeout: 10_000 });
  await sleep(500);
  const postInspect = await inspectWhatsAppWindow(recipient, message);

  if (postInspect.accessibilityDenied || !postInspect.windowFound) {
    const reason = postInspect.accessibilityDenied
      ? 'Verification unavailable: macOS Accessibility permission is denied.'
      : (postInspect.error || 'Verification unavailable: WhatsApp window is not open.');
    const report = buildWhatsAppReport({
      outcome: 'MESSAGE FAILED',
      recipientRequested: recipient,
      recipientMatchConfirmed: false,
      messageExact: message,
      inputFieldFound: false,
      inputVerified: false,
      sendTriggered: false,
      outgoingMessageFound: false,
      tickStatus: 'unavailable',
      verificationAvailable: false,
      verificationNote: reason,
      failureReason: reason,
      sendId,
      steps: [
        { step: 5, label: 'Independent Verification', status: 'unavailable', detail: reason },
        { step: 6, label: 'Honest Outcome Report', status: 'done', detail: 'MESSAGE FAILED' },
      ],
    });
    return { ok: false, output: 'MESSAGE FAILED — ' + reason, deliveryNote: reason, whatsappReport: report };
  }

  const report = classifyPostSendReport(recipient, message, sendId, true, 'independent_recheck', postInspect);
  return {
    ok: true,
    output: \`\${report.outcome}. \${report.verificationNote}\`,
    deliveryNote: report.verificationNote,
    whatsappReport: report,
  };
}

async function getMacOsVersion() {
  try {
    const { stdout } = await execFileAsync('sw_vers', ['-productVersion'], { timeout: 3000 });
    return 'macOS ' + stdout.trim();
  } catch {
    return 'macOS';
  }
}

async function getInstalledApps() {
  try {
    const entries = fs.readdirSync('/Applications');
    return entries
      .filter((name) => name.endsWith('.app'))
      .map((name) => name.replace(/\\.app$/, ''))
      .sort()
      .slice(0, 80);
  } catch {
    return [];
  }
}

const permissionState = {
  automation: 'unknown',
  fullDiskAccess: 'unknown',
  accessibility: 'unknown',
  contacts: 'unknown',
};

async function getLiveMacContext() {
  try {
    const frontmostApp = await runAppleScript(
      'tell application "System Events" to get name of first application process whose frontmost is true',
      [],
      5000,
    );
    const runningRaw = await runAppleScript(
      'tell application "System Events" to get name of every application process whose background only is false',
      [],
      5000,
    );
    permissionState.automation = 'granted';
    const runningApps = runningRaw
      ? runningRaw.split(',').map((s) => s.trim()).filter(Boolean)
      : [];
    return { frontmostApp, runningApps };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    if (msg.includes('-1743') || /not authorized/i.test(msg)) {
      permissionState.automation = 'denied';
    }
    return { frontmostApp: '', runningApps: [] };
  }
}

async function searchMacContacts(query) {
  const clean = String(query || '').trim().slice(0, 80);
  if (!clean) return { ok: true, contacts: [], output: 'Contact search query is required.' };
  const script = [
    'on run argv',
    '  set q to item 1 of argv',
    '  set outLines to {}',
    '  tell application "Contacts"',
    '    set matchedPeople to (every person whose name contains q)',
    '    set maxCount to count of matchedPeople',
    '    if maxCount > 8 then set maxCount to 8',
    '    repeat with i from 1 to maxCount',
    '      set p to item i of matchedPeople',
    '      set pName to name of p',
    '      set phoneList to {}',
    '      repeat with ph in phones of p',
    '        set end of phoneList to (value of ph as text)',
    '      end repeat',
    '      set emailList to {}',
    '      repeat with em in emails of p',
    '        set end of emailList to (value of em as text)',
    '      end repeat',
    '      set AppleScript\\x27s text item delimiters to "|"',
    '      set phoneStr to phoneList as text',
    '      set emailStr to emailList as text',
    '      set AppleScript\\x27s text item delimiters to ""',
    '      set end of outLines to (pName & "\\t" & phoneStr & "\\t" & emailStr)',
    '    end repeat',
    '  end tell',
    '  set AppleScript\\x27s text item delimiters to linefeed',
    '  return outLines as text',
    'end run',
  ].join('\\n');

  try {
    const raw = await runAppleScript(script, [clean], 10_000);
    permissionState.contacts = 'granted';
    const contacts = raw
      ? raw
          .split(/\\r?\\n/)
          .filter(Boolean)
          .map((line) => {
            const [name = '', phonesRaw = '', emailsRaw = ''] = line.split('\\t');
            return {
              name: name.trim(),
              phones: phonesRaw.split('|').map((s) => s.trim()).filter(Boolean),
              emails: emailsRaw.split('|').map((s) => s.trim()).filter(Boolean),
            };
          })
          .filter((c) => c.name.length > 0)
      : [];
    return {
      ok: true,
      contacts,
      output:
        contacts.length === 0
          ? \`No Apple Contacts matched "\${clean}".\`
          : \`Found \${contacts.length} matching contact(s): \${contacts.map((c) => c.name).join(', ')}.\`,
    };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    if (msg.includes('-1743') || /not authorized|denied/i.test(msg)) {
      permissionState.contacts = 'denied';
      return {
        ok: false,
        contacts: [],
        output: 'Contacts access was denied by macOS. Enable Terminal / node in System Settings > Privacy & Security > Contacts & Automation.',
      };
    }
    return { ok: false, contacts: [], output: 'Could not query Apple Contacts: ' + msg };
  }
}

async function pollAppleMailUnread() {
  const script = [
    'tell application "System Events"',
    '  set mailRunning to (exists process "Mail")',
    'end tell',
    'if not mailRunning then return ""',
    'tell application "Mail"',
    '  set unreadMsgs to (messages of inbox whose read status is false)',
    '  set totalCount to count of unreadMsgs',
    '  if totalCount is 0 then return ""',
    '  if totalCount > 8 then set totalCount to 8',
    '  set rows to {}',
    '  repeat with i from 1 to totalCount',
    '    set m to item i of unreadMsgs',
    '    set mId to (id of m as text)',
    '    set mSender to (sender of m as text)',
    '    set mSubject to (subject of m as text)',
    '    set mDate to (date received of m as «class isot» as string)',
    '    set mBody to ""',
    '    try',
    '      set rawBody to (content of m as text)',
    '      if length of rawBody > 260 then',
    '        set mBody to text 1 thru 260 of rawBody',
    '      else',
    '        set mBody to rawBody',
    '      end if',
    '    end try',
    '    set end of rows to (mId & "<<<F>>>" & mSender & "<<<F>>>" & mSubject & "<<<F>>>" & mDate & "<<<F>>>" & mBody)',
    '  end repeat',
    '  set AppleScript\\x27s text item delimiters to "<<<R>>>"',
    '  return rows as text',
    'end tell',
  ].join('\\n');

  try {
    const raw = await runAppleScript(script, [], 8000);
    if (!raw) return [];
    const results = [];
    for (const row of raw.split('<<<R>>>')) {
      const parts = row.split('<<<F>>>');
      if (parts.length < 5) continue;
      const [id, rawSender, subject, rawDate, rawBody] = parts;
      const cleanId = id.trim();
      if (!cleanId) continue;
      const senderClean = rawSender.trim();
      const emailMatch = senderClean.match(/<([^>]+)>/);
      const senderHandle = emailMatch ? emailMatch[1].trim() : senderClean;
      const senderName = emailMatch ? senderClean.replace(/<[^>]+>/, '').replace(/"/g, '').trim() || senderHandle : senderClean;
      const preview = rawBody.replace(/\\s+/g, ' ').trim().slice(0, 240) || subject.trim() || '(No preview available)';
      let isoTs = new Date().toISOString();
      const parsedDate = Date.parse(rawDate.trim());
      if (!Number.isNaN(parsedDate)) isoTs = new Date(parsedDate).toISOString();
      results.push({
        id: 'mail_' + cleanId,
        fingerprint: 'Mail:' + cleanId,
        app: 'Mail',
        sender: senderName.slice(0, 100),
        senderHandle: senderHandle.slice(0, 140),
        subject: subject.trim().slice(0, 160),
        preview,
        timestamp: isoTs,
        unread: true,
      });
    }
    return results;
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    if (msg.includes('-1743') || /not authorized/i.test(msg)) {
      permissionState.automation = 'denied';
    }
    return [];
  }
}

async function pollAppleMessagesIncoming() {
  const dbPath = path.join(os.homedir(), 'Library', 'Messages', 'chat.db');
  if (!fs.existsSync(dbPath)) {
    return [];
  }
  const sql = [
    'SELECT',
    '  m.ROWID AS rowid,',
    '  COALESCE(m.text, "") AS text,',
    '  m.date AS apple_date,',
    '  COALESCE(h.id, c.chat_identifier, "Unknown") AS sender_handle,',
    '  COALESCE(c.display_name, "") AS chat_name',
    'FROM message m',
    'LEFT JOIN handle h ON m.handle_id = h.ROWID',
    'LEFT JOIN chat_message_join cmj ON cmj.message_id = m.ROWID',
    'LEFT JOIN chat c ON c.ROWID = cmj.chat_id',
    'WHERE m.is_from_me = 0',
    '  AND m.text IS NOT NULL',
    '  AND length(trim(m.text)) > 0',
    'ORDER BY m.ROWID DESC',
    'LIMIT 10;',
  ].join(' ');

  try {
    const { stdout } = await execFileAsync(
      'sqlite3',
      ['-readonly', '-json', dbPath, sql],
      { timeout: 6000 },
    );
    permissionState.fullDiskAccess = 'granted';
    const trimmed = stdout.trim();
    if (!trimmed) return [];
    const rows = JSON.parse(trimmed);
    if (!Array.isArray(rows)) return [];
    const APPLE_EPOCH_MS = Date.UTC(2001, 0, 1, 0, 0, 0);
    return rows.map((r) => {
      const rawDate = Number(r.apple_date || 0);
      // macOS High Sierra+ stores nanoseconds since 2001-01-01; older versions store seconds
      const offsetMs = rawDate > 1e12 ? Math.floor(rawDate / 1e6) : rawDate * 1000;
      const ts = rawDate > 0 ? new Date(APPLE_EPOCH_MS + offsetMs).toISOString() : new Date().toISOString();
      const handle = String(r.sender_handle || 'Unknown').trim();
      const displayName = String(r.chat_name || '').trim() || handle;
      return {
        id: 'imsg_' + String(r.rowid),
        fingerprint: 'Messages:' + String(r.rowid),
        app: 'Messages',
        sender: displayName.slice(0, 100),
        senderHandle: handle.slice(0, 140),
        preview: String(r.text || '').replace(/\\s+/g, ' ').trim().slice(0, 260),
        timestamp: ts,
        unread: true,
      };
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    if (/authorization denied|unable to open database|permission denied|operation not permitted/i.test(msg)) {
      permissionState.fullDiskAccess = 'denied';
    }
    return [];
  }
}

function buildPermissionsReport() {
  const notes = [];
  if (permissionState.fullDiskAccess === 'denied') {
    notes.push('iMessage inbox reading requires Full Disk Access: System Settings > Privacy & Security > Full Disk Access > enable Terminal (or node).');
  }
  if (permissionState.automation === 'denied') {
    notes.push('App control & Apple Mail reading require Automation permission: System Settings > Privacy & Security > Automation.');
  }
  if (permissionState.accessibility === 'denied') {
    notes.push('Hands-free media keys & WhatsApp/Slack auto-paste require Accessibility permission: System Settings > Privacy & Security > Accessibility.');
  }
  if (permissionState.contacts === 'denied') {
    notes.push('Contact name disambiguation requires Contacts permission: System Settings > Privacy & Security > Contacts.');
  }
  return {
    automation: permissionState.automation,
    fullDiskAccess: permissionState.fullDiskAccess,
    accessibility: permissionState.accessibility,
    contacts: permissionState.contacts,
    notes,
    supportedInboxApps: ['Messages (iMessage/SMS with Full Disk Access)', 'Apple Mail (when Mail.app is open with Automation)'],
    unsupportedInboxApps: UNSUPPORTED_INBOX_APPS,
  };
}

let cachedContext = { frontmostApp: '', runningApps: [] };
let contextRefreshInFlight = false;
let cachedInbox = [];
let lastInboxPollMs = 0;
let inboxRefreshInFlight = false;

function refreshContextInBackground() {
  if (contextRefreshInFlight) return;
  contextRefreshInFlight = true;
  getLiveMacContext()
    .then((ctx) => {
      if (ctx.frontmostApp || ctx.runningApps.length > 0) {
        cachedContext = ctx;
      }
    })
    .catch(() => {})
    .finally(() => {
      contextRefreshInFlight = false;
    });
}

async function pollIncomingMessages(force = false) {
  const now = Date.now();
  if (!force && now - lastInboxPollMs < 10_000) {
    return { messages: cachedInbox, permissions: buildPermissionsReport() };
  }
  lastInboxPollMs = now;
  const [imessages, emails] = await Promise.all([
    pollAppleMessagesIncoming(),
    pollAppleMailUnread(),
  ]);
  const combined = [...imessages, ...emails].sort(
    (a, b) => Date.parse(b.timestamp) - Date.parse(a.timestamp),
  );
  // Deduplicate strictly by stable fingerprint
  const seen = new Set();
  const deduped = [];
  for (const item of combined) {
    if (seen.has(item.fingerprint)) continue;
    seen.add(item.fingerprint);
    deduped.push(item);
  }
  cachedInbox = deduped.slice(0, 20);
  return { messages: cachedInbox, permissions: buildPermissionsReport() };
}

function refreshInboxInBackground(force = false) {
  if (inboxRefreshInFlight) return;
  inboxRefreshInFlight = true;
  pollIncomingMessages(force)
    .catch(() => {})
    .finally(() => {
      inboxRefreshInFlight = false;
    });
}

async function controlBrowserMedia(mediaCommand, appName) {
  const browser = appName && SUPPORTED_BROWSERS.has(appName) ? appName : 'Google Chrome';
  const cmd = mediaCommand || 'play_pause';

  // Map to standard YouTube / HTML5 video keyboard shortcuts
  const keyMap = {
    play_pause: 'k',
    mute: 'm',
    forward: 'l',
    back: 'j',
  };
  const key = keyMap[cmd] || 'k';

  // Try Chromium JS video control first if Chrome/Arc/Brave/Edge is running, else fall back to keyboard shortcut
  if (browser === 'Google Chrome' || browser === 'Arc' || browser === 'Brave Browser' || browser === 'Microsoft Edge') {
    const jsSnippet =
      cmd === 'play_pause'
        ? '(function(){var v=document.querySelector("video");if(!v)return "NO_VIDEO";if(v.paused){v.play();return "RESUMED";}else{v.pause();return "PAUSED";}})()'
        : cmd === 'mute'
          ? '(function(){var v=document.querySelector("video");if(!v)return "NO_VIDEO";v.muted=!v.muted;return v.muted?"MUTED":"UNMUTED";})()'
          : cmd === 'forward'
            ? '(function(){var v=document.querySelector("video");if(!v)return "NO_VIDEO";v.currentTime=Math.min(v.duration||v.currentTime+10,v.currentTime+10);return "FORWARD_10S";})()'
            : '(function(){var v=document.querySelector("video");if(!v)return "NO_VIDEO";v.currentTime=Math.max(0,v.currentTime-10);return "BACK_10S";})()';
    try {
      const jsOut = await runAppleScript(
        [
          'on run argv',
          '  set bApp to item 1 of argv',
          '  set jsCode to item 2 of argv',
          '  tell application bApp',
          '    if (count of windows) is 0 then return "NO_WINDOW"',
          '    return execute active tab of front window javascript jsCode',
          '  end tell',
          'end run',
        ].join('\\n'),
        [browser, jsSnippet],
        6000,
      );
      if (jsOut && jsOut !== 'NO_VIDEO' && jsOut !== 'NO_WINDOW') {
        return { ok: true, output: \`Video in \${browser}: \${jsOut.toLowerCase().replace('_', ' ')}.\` };
      }
    } catch {
      // Fall back to safe Accessibility keystroke if "Allow JavaScript from Apple Events" is off
    }
  }

  try {
    await runAppleScript(
      [
        'on run argv',
        '  set bApp to item 1 of argv',
        '  set k to item 2 of argv',
        '  tell application bApp to activate',
        '  delay 0.25',
        '  tell application "System Events" to keystroke k',
        'end run',
      ].join('\\n'),
      [browser, key],
      6000,
    );
    permissionState.accessibility = 'granted';
    return {
      ok: true,
      output: \`Sent "\${cmd.replace('_', ' ')}" control (\${key}) to active \${browser} window.\`,
    };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    if (msg.includes('1002') || /assistive|accessibility|not allowed/i.test(msg)) {
      permissionState.accessibility = 'denied';
      throw new Error(
        \`Cannot pause/resume video in \${browser} yet: enable Chrome "View > Developer > Allow JavaScript from Apple Events" OR grant Terminal Accessibility access in System Settings > Privacy & Security > Accessibility.\`,
      );
    }
    throw new Error(\`Could not control playback in \${browser}: \${msg}\`);
  }
}

async function executeAction(payload) {
  const action = payload.action;

  if (action === 'open_app') {
    const appName = validateAppName(payload.appName);
    try {
      await execFileAsync('open', ['-a', appName], { timeout: 10_000 });
      refreshContextInBackground();
      return { ok: true, output: \`Opened \${appName} on your Mac.\` };
    } catch (firstErr) {
      // Try case-insensitive match against installed /Applications before failing
      const installed = await getInstalledApps();
      const lower = appName.toLowerCase();
      const matched =
        installed.find((a) => a.toLowerCase() === lower) ||
        installed.find((a) => a.toLowerCase().includes(lower));
      if (matched) {
        const safeMatched = validateAppName(matched);
        await execFileAsync('open', ['-a', safeMatched], { timeout: 10_000 });
        refreshContextInBackground();
        return { ok: true, output: \`Opened \${safeMatched} on your Mac.\` };
      }
      throw firstErr;
    }
  }

  if (action === 'open_url') {
    const parsed = new URL(String(payload.url || ''));
    if (!ALLOWED_SCHEMES.has(parsed.protocol.toLowerCase())) {
      throw new Error('Blocked unsupported URL scheme: ' + parsed.protocol);
    }
    if (payload.appName) {
      const targetApp = validateAppName(payload.appName);
      await execFileAsync('open', ['-a', targetApp, parsed.toString()], { timeout: 10_000 });
      return { ok: true, output: \`Opened link in \${targetApp} on your Mac.\` };
    }
    await execFileAsync('open', [parsed.toString()], { timeout: 10_000 });
    return { ok: true, output: \`Opened \${parsed.protocol}// link on your Mac.\` };
  }

  if (action === 'search_contacts') {
    const res = await searchMacContacts(payload.query || payload.recipient || '');
    return {
      ok: res.ok,
      output: res.output,
      contacts: res.contacts,
      meta: { permissions: buildPermissionsReport() },
    };
  }

  if (action === 'poll_messages') {
    const inbox = await pollIncomingMessages(true);
    return {
      ok: true,
      output:
        inbox.messages.length > 0
          ? \`Found \${inbox.messages.length} recent supported message(s) across Messages & Mail.\`
          : 'No new supported messages detected right now.',
      meta: { incomingMessages: inbox.messages, permissions: inbox.permissions },
    };
  }

  if (action === 'media_control') {
    const targetBrowser = payload.appName ? validateAppName(payload.appName) : 'Google Chrome';
    return await controlBrowserMedia(payload.mediaCommand || 'play_pause', targetBrowser);
  }

  if (action === 'list_apps') {
    const ctx = await getLiveMacContext();
    const installed = await getInstalledApps();
    return {
      ok: true,
      output: \`Frontmost: \${ctx.frontmostApp || 'Unknown'}. Running (\${ctx.runningApps.length}): \${ctx.runningApps.slice(0, 12).join(', ')}.\`,
      meta: { ...ctx, installedApps: installed, permissions: buildPermissionsReport() },
    };
  }

  if (action === 'read_context') {
    const ctx = await getLiveMacContext();
    let windowTitle = '';
    try {
      windowTitle = await runAppleScript(
        'tell application "System Events" to get name of front window of (first application process whose frontmost is true)',
      );
    } catch {
      // Accessibility optional for window title
    }
    return {
      ok: true,
      output: \`Active app: \${ctx.frontmostApp || 'Unknown'}\${windowTitle ? ' · Window: ' + windowTitle : ''}.\`,
      meta: { ...ctx, permissions: buildPermissionsReport() },
    };
  }

  if (action === 'create_note') {
    const title = String(payload.subject || 'AETHER Note').slice(0, 160);
    const body = String(payload.message || '').slice(0, 6000);
    const script = [
      'on run argv',
      '  set noteTitle to item 1 of argv',
      '  set noteBody to item 2 of argv',
      '  tell application "Notes"',
      '    activate',
      '    make new note at folder "Notes" with properties {name:noteTitle, body:noteBody}',
      '  end tell',
      '  return "Created note: " & noteTitle',
      'end run',
    ].join('\\n');
    const out = await runAppleScript(script, [title, body]);
    return { ok: true, output: out || \`Created note "\${title}" in Apple Notes.\` };
  }

  if (action === 'run_shortcut') {
    const shortcutName = String(payload.shortcutName || '').trim();
    if (!shortcutName || shortcutName.startsWith('-') || /[\\\\/\\n\\r]/.test(shortcutName)) {
      throw new Error('Invalid shortcut name.');
    }
    const { stdout } = await execFileAsync('shortcuts', ['run', shortcutName], { timeout: 25_000 });
    return { ok: true, output: stdout.trim() || \`Executed macOS Shortcut "\${shortcutName}".\` };
  }

  if (action === 'reply_messages') {
    const recipient = String(payload.recipient || '').trim();
    const message = String(payload.message || '').trim();
    const script = [
      'on run argv',
      '  set targetBuddy to item 1 of argv',
      '  set msgText to item 2 of argv',
      '  tell application "Messages"',
      '    try',
      '      set targetService to 1st account whose service type = iMessage',
      '      set targetParticipant to participant targetBuddy of targetService',
      '      send msgText to targetParticipant',
      '      return "Dispatched via Apple Messages to " & targetBuddy',
      '    on error',
      '      try',
      '        set targetChat to first chat whose name contains targetBuddy',
      '        send msgText to targetChat',
      '        return "Dispatched via Apple Messages chat " & targetBuddy',
      '      on error errMsg',
      '        error "Could not locate Messages recipient \\"" & targetBuddy & "\\": " & errMsg',
      '      end try',
      '    end try',
      '  end tell',
      'end run',
    ].join('\\n');
    const out = await runAppleScript(script, [recipient, message]);
    return {
      ok: true,
      output: out || \`Handed message for \${recipient} to Apple Messages.\`,
      deliveryNote: 'Dispatched via Apple Messages AppleScript. Read/delivery receipts are managed inside Messages.app.',
    };
  }

  if (action === 'reply_mail') {
    const recipient = String(payload.recipient || '').trim();
    const subject = String(payload.subject || 'Re: Follow-up').trim();
    const body = String(payload.message || '').trim();
    const autoSend = payload.autoSend ? 'true' : 'false';
    const script = [
      'on run argv',
      '  set toAddr to item 1 of argv',
      '  set msgSubject to item 2 of argv',
      '  set msgBody to item 3 of argv',
      '  set shouldSend to item 4 of argv',
      '  tell application "Mail"',
      '    set newMessage to make new outgoing message with properties {subject:msgSubject, content:msgBody & return & return, visible:true}',
      '    tell newMessage',
      '      make new to recipient at end of to recipients with properties {address:toAddr}',
      '      if shouldSend is "true" then',
      '        send',
      '        return "Queued email in Apple Mail Outbox to " & toAddr',
      '      else',
      '        return "Opened Apple Mail draft to " & toAddr',
      '      end if',
      '    end tell',
      '  end tell',
      'end run',
    ].join('\\n');
    const out = await runAppleScript(script, [recipient, subject, body, autoSend]);
    return {
      ok: true,
      output: out || \`Prepared Apple Mail for \${recipient}.\`,
      deliveryNote: autoSend === 'true'
        ? 'Handed to Apple Mail for SMTP delivery. Check Mail Sent folder for carrier confirmation.'
        : 'Opened as draft in Apple Mail (not sent).',
    };
  }

  if (action === 'whatsapp_prepare') {
    return await executeWhatsAppPrepare(payload);
  }

  if (action === 'whatsapp_send') {
    return await executeWhatsAppSend(payload);
  }

  if (action === 'whatsapp_verify') {
    return await executeWhatsAppVerify(payload);
  }

  if (action === 'reply_whatsapp') {
    // Route legacy reply_whatsapp strictly through the verified 6-step protocol (never blind send)
    return payload.autoSend
      ? await executeWhatsAppSend(payload)
      : await executeWhatsAppPrepare(payload);
  }

  if (action === 'reply_app') {
    const appName = validateAppName(payload.appName || 'Slack');
    const recipient = String(payload.recipient || '').trim();
    const message = String(payload.message || '').trim();
    const autoSend = Boolean(payload.autoSend);

    await execFileAsync('open', ['-a', appName], { timeout: 10_000 });
    await sleep(750);

    try {
      if (recipient && QUICK_SWITCH_APPS.has(appName)) {
        await copyToClipboard(recipient);
        await runAppleScript([
          'on run argv',
          '  set targetApp to item 1 of argv',
          '  tell application targetApp to activate',
          '  delay 0.3',
          '  tell application "System Events"',
          '    keystroke "k" using command down',
          '    delay 0.3',
          '    keystroke "v" using command down',
          '    delay 0.5',
          '    key code 36',
          '  end tell',
          'end run',
        ].join('\\n'), [appName]);
        await sleep(500);
      }

      await copyToClipboard(message);
      await runAppleScript([
        'on run argv',
        '  set targetApp to item 1 of argv',
        '  set doSend to item 2 of argv',
        '  tell application targetApp to activate',
        '  delay 0.25',
        '  tell application "System Events"',
        '    keystroke "v" using command down',
        '    if doSend is "true" then',
        '      delay 0.25',
        '      key code 36',
        '    end if',
        '  end tell',
        'end run',
      ].join('\\n'), [appName, autoSend ? 'true' : 'false']);
      permissionState.accessibility = 'granted';
      return {
        ok: true,
        output: autoSend
          ? \`Focused \${appName}\${recipient ? ' (' + recipient + ')' : ''} and submitted your reply.\`
          : \`Focused \${appName}\${recipient ? ' (' + recipient + ')' : ''} and pasted your draft reply.\`,
        deliveryNote: \`\${appName} does not expose delivery confirmation over macOS automation.\`,
      };
    } catch {
      permissionState.accessibility = 'denied';
      await copyToClipboard(message);
      return {
        ok: true,
        output: \`Opened \${appName} and copied your reply to clipboard (press Cmd+V). Enable Terminal under System Settings > Privacy & Security > Accessibility to auto-paste and send.\`,
        deliveryNote: 'Copied to clipboard only — not sent automatically.',
      };
    }
  }

  throw new Error('Unsupported action: ' + action);
}

async function apiPost(apiPath, body) {
  const res = await fetch(SERVER_URL + apiPath, {
    method: 'POST',
    redirect: 'manual',
    headers: {
      'Content-Type': 'application/json',
      Authorization: 'Bearer ' + TOKEN,
    },
    body: JSON.stringify(body),
  });
  if (res.status === 401) throw new Error('TOKEN_REVOKED');
  if (res.status >= 300 && res.status < 400) throw new Error('AUTH_PROXY_REDIRECT');
  const contentType = res.headers.get('content-type') || '';
  if (!contentType.includes('application/json')) throw new Error('AUTH_PROXY_REDIRECT');
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || 'HTTP ' + res.status);
  return data;
}

function startLocalLoopbackServer(deviceName, macOsVersion, installedApps) {
  let browserConnectedLogged = false;

  // Refresh macOS context and inbox strictly in the background so GET /health ALWAYS responds in <5ms
  refreshContextInBackground();
  refreshInboxInBackground(false);
  setInterval(() => refreshContextInBackground(), 4500);
  setInterval(() => refreshInboxInBackground(false), 12_000);

  const server = http.createServer(async (req, res) => {
    const reqOrigin = req.headers.origin || '';
    if (ALLOWED_ORIGIN && reqOrigin === ALLOWED_ORIGIN) {
      res.setHeader('Access-Control-Allow-Origin', ALLOWED_ORIGIN);
      res.setHeader('Vary', 'Origin');
    }
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
    res.setHeader('Access-Control-Allow-Private-Network', 'true');
    res.setHeader('Cache-Control', 'no-store');

    if (req.method === 'OPTIONS') {
      res.writeHead(204);
      res.end();
      return;
    }

    if (!verifyBearer(req.headers.authorization)) {
      res.writeHead(401, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ ok: false, error: 'Unauthorized bridge token. Re-copy the latest command from Mac Control.' }));
      return;
    }

    if (req.method === 'GET' && req.url === '/health') {
      if (!browserConnectedLogged) {
        console.log('[AETHER] Browser connected! Live inbox, contacts, app launch, replies, and media control ready.');
        browserConnectedLogged = true;
      }
      // Instant non-blocking response from background cache (never stalls on osascript/sqlite3)
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({
        ok: true,
        mode: 'local_direct',
        deviceName,
        macOsVersion,
        frontmostApp: cachedContext.frontmostApp,
        runningApps: cachedContext.runningApps,
        installedApps,
        permissions: buildPermissionsReport(),
        incomingMessages: cachedInbox,
        timestamp: new Date().toISOString(),
      }));
      return;
    }

    if (req.method === 'GET' && req.url === '/messages') {
      const inbox = await pollIncomingMessages(true);
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({
        ok: true,
        messages: inbox.messages,
        permissions: inbox.permissions,
        timestamp: new Date().toISOString(),
      }));
      return;
    }

    if (req.method === 'POST' && req.url === '/execute') {
      let raw = '';
      for await (const chunk of req) {
        raw += chunk.toString();
        if (raw.length > 64 * 1024) {
          res.writeHead(413, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ ok: false, error: 'Payload too large.' }));
          return;
        }
      }
      try {
        const body = JSON.parse(raw || '{}');
        const payload = body.payload || body;
        console.log('[AETHER] Executing:', payload.action, payload.appName || payload.recipient || payload.query || '');
        const outcome = await executeAction(payload);
        console.log('[AETHER] Completed:', outcome.output);
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({
          ok: Boolean(outcome.ok),
          output: outcome.output || 'Done.',
          deliveryNote: outcome.deliveryNote,
          contacts: outcome.contacts,
          whatsappReport: outcome.whatsappReport,
          meta: outcome.meta,
        }));
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        console.error('[AETHER] Failed:', msg);
        res.writeHead(400, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ ok: false, error: msg }));
      }
      return;
    }

    res.writeHead(404, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ ok: false, error: 'Not found.' }));
  });

  server.listen(LOCAL_PORT, '127.0.0.1', () => {
    console.log('[AETHER] Direct Local Bridge listening on http://127.0.0.1:' + LOCAL_PORT + ' (loopback only)');
  });
  server.on('error', (err) => {
    if (err && err.code === 'EADDRINUSE') {
      console.error('[AETHER] Port ' + LOCAL_PORT + ' is already in use by another AETHER Bridge instance. Stop the older instance first.');
    } else {
      console.warn('[AETHER] Local port ' + LOCAL_PORT + ' notice:', err.message);
    }
  });
}

async function main() {
  const deviceName = os.hostname().replace(/\\.local$/, '') || 'Mac';
  const macOsVersion = await getMacOsVersion();
  const installedApps = await getInstalledApps();

  console.log('');
  console.log('=====================================================');
  console.log('  AETHER Mac Companion Bridge v2 — Online');
  console.log('  Device: ' + deviceName + ' (' + macOsVersion + ')');
  console.log('  Apps Detected: ' + installedApps.length);
  console.log('  Capabilities: Apps, Replies, Inbox Monitor, Contacts, Media');
  console.log('  Press Ctrl+C anytime to disconnect.');
  console.log('=====================================================');
  console.log('');

  startLocalLoopbackServer(deviceName, macOsVersion, installedApps);

  if (!SERVER_URL) {
    return;
  }

  let firstSync = true;

  while (true) {
    try {
      const [ctx, inbox] = await Promise.all([
        getLiveMacContext(),
        pollIncomingMessages(false),
      ]);
      await apiPost('/api/aether/mac/agent/heartbeat', {
        deviceName,
        macOsVersion,
        frontmostApp: ctx.frontmostApp,
        runningApps: ctx.runningApps,
        permissions: inbox.permissions,
        incomingMessages: inbox.messages,
        ...(firstSync ? { installedApps } : {}),
      });
      if (firstSync) {
        console.log('[AETHER] Cloud relay connected too. Listening on both Local Direct + Cloud.');
        firstSync = false;
      }

      const poll = await apiPost('/api/aether/mac/agent/poll', {
        deviceName,
        frontmostApp: ctx.frontmostApp,
        runningApps: ctx.runningApps,
      });

      if (poll && poll.command) {
        const cmd = poll.command;
        console.log('[AETHER] Executing:', cmd.summary, '(' + cmd.id + ')');
        try {
          const outcome = await executeAction(cmd.payload);
          await apiPost('/api/aether/mac/agent/result', {
            commandId: cmd.id,
            ok: Boolean(outcome.ok),
            output: outcome.output || 'Done.',
            deliveryNote: outcome.deliveryNote,
            contacts: outcome.contacts,
            whatsappReport: outcome.whatsappReport,
            meta: outcome.meta,
          });
          console.log('[AETHER] Completed:', outcome.output);
        } catch (execErr) {
          const msg = execErr instanceof Error ? execErr.message : String(execErr);
          await apiPost('/api/aether/mac/agent/result', {
            commandId: cmd.id,
            ok: false,
            output: '',
            error: msg,
          });
          console.error('[AETHER] Action failed:', msg);
        }
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      if (msg === 'TOKEN_REVOKED') {
        console.error('[AETHER] Pairing token was revoked or replaced in AETHER. Exiting cleanly.');
        process.exit(0);
      }
      if (msg === 'AUTH_PROXY_REDIRECT') {
        console.log('[AETHER] Direct Local Mode ready (http://127.0.0.1:' + LOCAL_PORT + '). Keep this Terminal or LaunchAgent running while using AETHER!');
        return;
      }
      console.error('[AETHER] Cloud relay retry in 5s:', msg);
      await sleep(5000);
    }
  }
}

main();
`;
}
