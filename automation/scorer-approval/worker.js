import { probeMmbelwaPreview } from '../mmbelwa-sync/worker-preview-probe.mjs';
import { dashboardResponse } from '../admin-center/dashboard.mjs';
import { monitorCredentialsIfDue } from '../admin-center/credentials.mjs';
import { monitorCron, healthResponse } from '../health-monitor/health.mjs';
import { scanMissingMatches } from '../match-monitor/missing.mjs';
import { validateReviewMatches, lineupMessageValues, validatePartialLineup, correctLineupSlot } from '../instagram-lineup/review-message.mjs';
import { fetchLineupFeed, scanInstagramLineups } from '../instagram-lineup/discover.mjs';
import { planCupForfeits } from '../forfeit-approval/plan-cup-forfeits.mjs';
import { scanYoutubeHighlights } from '../youtube-highlights/rss.mjs';
import { detectForfeit } from '../forfeit-approval/detect-forfeit.mjs';
import { planCupScorers } from '../cup-sync/plan-scorers.mjs';
import { buildLeagueProposal, fixtureGroupKey, teamKey, scorerFingerprint, revisionDecision, approvalAllowed, fetchLeagueSupplement, groupLeagueSnapshots, fixtureIdentity, sourceRows, recordedLeagueResults, recordedLeagueCorrection, historicalScorerIndex, sameRecordedResult, evidenceVersion, alternateAnalysis, explicitLeagueForfeit, leagueHasEarlierGoalEvidence, leagueFinalSnapshot } from "./league-scorer-evidence.mjs";
import { identity, isLeague, loadInventory, resolveHistory, unchanged, checkpoint, legacyCheckpoint, deliveryReady, terminalMarker, makeMarker } from "./league-kv-safety.mjs";
const API_URL = "https://api.chizumulu.net/v1/structured?limit=40";
const MAX_PROPOSAL_AGE_SECONDS = 60 * 60 * 24 * 14;
const FINISHED_STATUS = /^(full[_\s-]?time|ft|finished|final|ended|completed|match[_\s-]?ended)$/i;

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname.startsWith("/admin/dashboard")) {
      const response = await dashboardResponse(request, env);
      if (response) return response;
    }
    if (url.pathname === "/webhook" && request.method === "GET") {
      return verifyWebhook(url, env);
    }
    if (url.pathname === "/webhook" && request.method === "POST") {
      return receiveWebhook(request, env);
    }
    if (url.pathname === "/admin/lineup-proposal" && request.method === "POST") {
      return receiveLineupProposal(request, env);
    }
    if (url.pathname === "/admin/lineup-diagnostics" && request.method === "POST") {
      return runLineupDiagnostics(request, env);
    }
    if (url.pathname === "/health/automation" && request.method === "GET") return healthResponse(env);
    if (url.pathname === "/health") {
      return Response.json({ ok: true });
    }
    if (url.pathname === "/admin/diagnostics" && request.method === "POST") {
      return runDiagnostics(request, env);
    }
    if (url.pathname === "/admin/diagnostics") {
      return new Response("Method not allowed", { status: 405, headers: { allow: "POST" } });
    }
    if (url.pathname === "/admin/resend" && request.method === "POST") {
      return runAuthorizedResend(request, env);
    }
    if (url.pathname === "/admin/resend") {
      return new Response("Method not allowed", { status: 405, headers: { allow: "POST" } });
    }
    if (url.pathname === "/admin/scan" && request.method === "POST") {
      return runAuthorizedScan(request, env);
    }
    if (url.pathname === "/admin/scan") {
      return new Response("Method not allowed", { status: 405, headers: { allow: "POST" } });
    }
    return new Response("Not found", { status: 404 });
  },

  async scheduled(_event, env, ctx) {
    if (env.ADMIN_CENTER_ENABLED === "true") {
      ctx.waitUntil(monitorCredentialsIfDue(env).catch(() => {
        console.error(JSON.stringify({event:"credential_monitor_storage_failed"}));
      }));
    }
    const tasks = [
      {name:"league",enabled:true,run:()=>scanForCompletedMatches(env)},
      {name:"cup",enabled:env.CUP_APPROVALS_ENABLED==="true",run:()=>scanCupApprovals(env)},
      {name:"youtube",enabled:env.YOUTUBE_HIGHLIGHTS_ENABLED==="true",run:()=>scanYoutubeHighlights(env)},
      {name:"instagram",enabled:env.INSTAGRAM_LINEUP_ENABLED==="true",run:()=>scanInstagramLineups(env)},
      {name:"missing_matches",enabled:env.MATCH_MISSING_ENABLED==="true",run:()=>scanMissingMatches(env)}
    ];
    // Opt-in, read-only probe; disabled leaves existing task list and health shape unchanged.
    if (env.MMBELWA_PREVIEW_ENABLED === "true") tasks.push({name:"mmbelwa_preview",enabled:true,run:()=>probeMmbelwaPreview(env)});
    ctx.waitUntil(env.HEALTH_MONITOR_ENABLED==="true"
      ? monitorCron(env,tasks)
      : Promise.allSettled(tasks.filter(t=>t.enabled).map(t=>t.run())));
  }
};

async function runDiagnostics(request, env) {
  const expectedToken = String(env.DIAGNOSTIC_TOKEN || "");
  const authorization = request.headers.get("authorization") || "";
  const suppliedToken = authorization.match(/^Bearer\s+(.+)$/i)?.[1] || "";
  if (!expectedToken || !constantTimeEqual(suppliedToken, expectedToken)) {
    return Response.json({ ok: false, error: "Unauthorized" }, { status: 401 });
  }

  let body = {};
  try {
    body = await request.json();
    if (!body || typeof body !== "object" || Array.isArray(body)) throw new Error("Expected a JSON object");
  } catch {
    return Response.json({ ok: false, error: "Send a JSON object with sendTest set to true or false" }, { status: 400 });
  }

  const sendTest = body.sendTest === true;
  const base = String(env.WHATSAPP_GRAPH_URL || "").replace(/\/$/, "");
  const phoneId = String(env.WHATSAPP_PHONE_NUMBER_ID || "");
  const wabaId = String(env.WHATSAPP_BUSINESS_ACCOUNT_ID || "");
  const templateName = String(env.WHATSAPP_TEMPLATE_NAME || "");
  const language = String(env.WHATSAPP_TEMPLATE_LANGUAGE || "ko");
  const token = String(env.WHATSAPP_ACCESS_TOKEN || "");
  const recipient = String(env.WHATSAPP_ADMIN_WA_ID || "");
  const result = {
    checkedAt: new Date().toISOString(),
    sendTestRequested: sendTest,
    checks: {
      configuration: {
        ok: Boolean(base && phoneId && wabaId && templateName && language && token),
        graphUrlConfigured: Boolean(base),
        accessTokenConfigured: Boolean(token),
        phoneNumberIdConfigured: Boolean(phoneId),
        businessAccountIdConfigured: Boolean(wabaId),
        templateNameConfigured: Boolean(templateName),
        templateLanguageConfigured: Boolean(language),
        testRecipientConfigured: Boolean(recipient)
      },
      accessToken: { ok: false, skipped: true },
      phoneNumber: { ok: false, skipped: true },
      template: { ok: false, skipped: true },
      testMessage: { requested: sendTest, ok: null, skipped: !sendTest }
    }
  };

  let graphUrl;
  try {
    graphUrl = new URL(base);
    if (graphUrl.protocol !== "https:" || graphUrl.hostname !== "graph.facebook.com") {
      throw new Error("WHATSAPP_GRAPH_URL must use https://graph.facebook.com/<version>");
    }
  } catch (error) {
    result.checks.configuration.ok = false;
    result.checks.configuration.error = error.message;
  }

  if (result.checks.configuration.ok && graphUrl) {
    const phoneResult = await callMeta(
      base + "/" + encodeURIComponent(phoneId) + "?fields=id,display_phone_number,verified_name",
      token
    );
    result.checks.accessToken = metaCheck(phoneResult);
    result.checks.phoneNumber = {
      ...metaCheck(phoneResult),
      idMatches: String(phoneResult.body?.id || "") === phoneId,
      displayPhoneNumber: phoneResult.body?.display_phone_number || null,
      verifiedName: phoneResult.body?.verified_name || null
    };
    result.checks.phoneNumber.ok = result.checks.phoneNumber.ok && result.checks.phoneNumber.idMatches;

    const templateUrl = new URL(base + "/" + encodeURIComponent(wabaId) + "/message_templates");
    templateUrl.searchParams.set("name", templateName);
    templateUrl.searchParams.set("fields", "name,status,language,quality_score,components");
    templateUrl.searchParams.set("limit", "100");
    const templateResult = await callMeta(templateUrl.toString(), token);
    const candidates = Array.isArray(templateResult.body?.data) ? templateResult.body.data : [];
    const template = candidates.find(item =>
      item && item.name === templateName && item.language === language
    ) || null;
    const templateStatus = String(template?.status || "").toUpperCase();
    const templateComponents = Array.isArray(template?.components) ? template.components : [];
    const templateBody = templateComponents.find(component =>
      String(component.type || "").toUpperCase() === "BODY"
    );
    const bodyNumbers = Array.from(String(templateBody?.text || "").matchAll(/\{\{\s*(\d+)\s*\}\}/g), m => Number(m[1]));
    const bodyVariablesOk = bodyNumbers.length === 4 &&
      [1, 2, 3, 4].every(number => bodyNumbers.includes(number));
    const buttonComponent = templateComponents.find(component =>
      String(component.type || "").toUpperCase() === "BUTTONS"
    );
    const buttonTitles = (buttonComponent?.buttons || []).map(button => String(button.text || "").trim());
    const normalizeButton = value => {
      const text = value.toLowerCase();
      if (text === "승인" || text === "approve") return "approve";
      if (text === "보류" || text === "hold") return "hold";
      if (text === "거절" || text === "reject") return "reject";
      return text;
    };
    const expectedButtons = ["approve", "hold", "reject"];
    const buttonOrderOk = buttonTitles.length === 3 &&
      buttonTitles.map(normalizeButton).every((value, index) => value === expectedButtons[index]);
    result.checks.template = {
      ...metaCheck(templateResult),
      found: Boolean(template),
      name: template?.name || templateName,
      language: template?.language || language,
      status: template?.status || null,
      qualityScore: template?.quality_score || null,
      bodyVariableNumbers: bodyNumbers,
      bodyVariablesOk,
      buttonTitles,
      buttonOrderOk,
      ok: Boolean(templateResult.ok && template && ["APPROVED", "ACTIVE"].includes(templateStatus) &&
        bodyVariablesOk && buttonOrderOk)
    };
    result.checks.template.error = templateResult.body?.error
      ? metaError(templateResult.body.error)
      : (!template ? { message: "Matching template name/language not found" } : null);
  } else {
    const skippedReason = result.checks.configuration.error || "Required Worker secrets are missing";
    result.checks.accessToken = { ok: false, skipped: true, reason: skippedReason };
    result.checks.phoneNumber = { ok: false, skipped: true, reason: skippedReason };
    result.checks.template = { ok: false, skipped: true, reason: skippedReason };
  }

  if (sendTest) {
    const prerequisitesOk = result.checks.accessToken.ok &&
      result.checks.phoneNumber.ok && result.checks.template.ok && Boolean(recipient);
    if (!prerequisitesOk) {
      result.checks.testMessage = {
        requested: true,
        ok: false,
        skipped: true,
        reason: recipient ? "Meta token, phone number, or approved template check failed" : "WHATSAPP_ADMIN_WA_ID is not configured"
      };
    } else {
      const testResult = await sendDiagnosticMessage(base, phoneId, token, recipient, templateName, language);
      result.checks.testMessage = {
        requested: true,
        ...metaCheck(testResult),
        response: testResult.body?.messages
          ? { messageIds: testResult.body.messages.map(message => message.id).filter(Boolean) }
          : null
      };
    }
  }

  const checkResults = [result.checks.accessToken, result.checks.phoneNumber, result.checks.template];
  result.ok = checkResults.every(check => check.ok) &&
    (!sendTest || result.checks.testMessage.ok === true);
  const logEntry = {
    event: "whatsapp_diagnostic",
    checkedAt: result.checkedAt,
    ok: result.ok,
    sendTestRequested: sendTest,
    checks: {
      accessToken: logCheck(result.checks.accessToken),
      phoneNumber: logCheck(result.checks.phoneNumber),
      template: logCheck(result.checks.template),
      testMessage: logCheck(result.checks.testMessage)
    }
  };
  console.log(JSON.stringify(logEntry));
  try {
    await env.APPROVALS.put("diagnostic:last", JSON.stringify(logEntry), { expirationTtl: 60 * 60 * 24 * 7 });
  } catch (error) {
    console.error(JSON.stringify({ event: "whatsapp_diagnostic_storage_error", message: error.message }));
    result.logStorageError = error.message;
  }
  return Response.json(result, { status: result.ok ? 200 : 502 });
}

async function callMeta(url, token) {
  let response;
  let body = null;
  try {
    response = await fetch(url, {
      headers: { authorization: "Bearer " + token, accept: "application/json" }
    });
    const raw = await response.text();
    try { body = raw ? JSON.parse(raw) : {}; }
    catch { body = { nonJsonResponse: raw.slice(0, 500) }; }
    return { ok: response.ok, status: response.status, body };
  } catch (error) {
    return { ok: false, status: null, body: { transportError: error.message } };
  }
}

function metaError(error) {
  if (!error) return null;
  return {
    code: error.code ?? null,
    subcode: error.error_subcode ?? null,
    type: error.type || null,
    message: String(error.message || "").slice(0, 500),
    fbtraceId: error.fbtrace_id || null
  };
}

function metaCheck(response) {
  const error = response.body?.error || null;
  return {
    ok: Boolean(response.ok && !error),
    httpStatus: response.status,
    error: metaError(error),
    transportError: response.body?.transportError || null
  };
}

function logCheck(check) {
  return {
    ok: check?.ok ?? false,
    skipped: check?.skipped ?? false,
    httpStatus: check?.httpStatus ?? null,
    error: check?.error || null,
    idMatches: check?.idMatches ?? null,
    found: check?.found ?? null,
    status: check?.status ?? null,
    bodyVariablesOk: check?.bodyVariablesOk ?? null,
    buttonOrderOk: check?.buttonOrderOk ?? null,
    requested: check?.requested ?? null
  };
}

async function sendDiagnosticMessage(base, phoneId, token, recipient, templateName, language) {
  const url = base + "/" + encodeURIComponent(phoneId) + "/messages";
  return callMetaPost(url, token, {
    messaging_product: "whatsapp",
    to: recipient,
    type: "template",
    template: {
      name: templateName,
      language: { code: language },
      components: [
        {
          type: "body",
          parameters: [
            { type: "text", text: "진단 테스트 - 실제 경기 데이터와 무관" },
            { type: "text", text: "테스트 홈팀 득점자" },
            { type: "text", text: "테스트 원정팀 득점자" },
            { type: "text", text: "DIAGNOSTIC-ONLY" }
          ]
        },
        ...["0", "1", "2"].map(index => ({
          type: "button",
          sub_type: "quick_reply",
          index,
          parameters: [{ type: "payload", payload: "diagnostic_test" }]
        }))
      ]
    }
  });
}

async function callMetaPost(url, token, body) {
  let response;
  let parsed = null;
  try {
    response = await fetch(url, {
      method: "POST",
      headers: {
        authorization: "Bearer " + token,
        "content-type": "application/json",
        accept: "application/json"
      },
      body: JSON.stringify(body)
    });
    const raw = await response.text();
    try { parsed = raw ? JSON.parse(raw) : {}; }
    catch { parsed = { nonJsonResponse: raw.slice(0, 500) }; }
    return { ok: response.ok, status: response.status, body: parsed };
  } catch (error) {
    return { ok: false, status: null, body: { transportError: error.message } };
  }
}

function verifyWebhook(url, env) {
  const mode = url.searchParams.get("hub.mode");
  const token = url.searchParams.get("hub.verify_token");
  const challenge = url.searchParams.get("hub.challenge");
  if (mode === "subscribe" && token && constantTimeEqual(token, env.META_VERIFY_TOKEN || "")) {
    return new Response(challenge || "", { status: 200 });
  }
  return new Response("Forbidden", { status: 403 });
}

async function receiveWebhook(request, env) {
  const raw = await request.text();
  const signature = request.headers.get("x-hub-signature-256") || "";
  if (!(await verifyMetaSignature(raw, signature, env.META_APP_SECRET || ""))) {
    return new Response("Invalid signature", { status: 401 });
  }

  let body;
  try { body = JSON.parse(raw); } catch { return new Response("Invalid JSON", { status: 400 }); }
  const messages = [];
  for (const entry of body.entry || []) {
    for (const change of entry.changes || []) {
      for (const message of change.value?.messages || []) messages.push(message);
    }
  }

  for (const message of messages) {
    const sender = String(message.from || "");
    if (!constantTimeEqual(sender, env.WHATSAPP_ADMIN_WA_ID || "")) continue;
    const payload = message.button?.payload || message.interactive?.button_reply?.id || "";
    if(message.type==="text" && /^수정\s/.test(String(message.text?.body||""))){
      await handleLineupCorrection(String(message.text.body),env);
      continue;
    }
    await handleAction(payload, env);
  }
  return new Response("EVENT_RECEIVED", { status: 200 });
}

async function runAuthorizedScan(request, env) {
  const expectedToken = String(env.DIAGNOSTIC_TOKEN || "");
  const authorization = request.headers.get("authorization") || "";
  const suppliedToken = authorization.match(/^Bearer\s+(.+)$/i)?.[1] || "";
  if (!expectedToken || !constantTimeEqual(suppliedToken, expectedToken)) {
    return Response.json({ ok: false, error: "Unauthorized" }, { status: 401 });
  }

  try {
    const summary = await scanForCompletedMatches(env);
    return Response.json({ ok: true, ...summary });
  } catch (error) {
    return Response.json({ ok: false, error: error.message || String(error) }, { status: 502 });
  }
}

async function runAuthorizedResend(request, env) {
  const expectedToken = String(env.DIAGNOSTIC_TOKEN || "");
  const authorization = request.headers.get("authorization") || "";
  const suppliedToken = authorization.match(/^Bearer\s+(.+)$/i)?.[1] || "";
  if (!expectedToken || !constantTimeEqual(suppliedToken, expectedToken)) {
    return Response.json({ ok: false, error: "Unauthorized" }, { status: 401 });
  }

  let body;
  try {
    body = await request.json();
  } catch {
    return Response.json({ ok: false, error: "Expected JSON with a matches array" }, { status: 400 });
  }
  if (!body || !Array.isArray(body.matches) || !body.matches.length || body.matches.length > 10) {
    return Response.json({ ok: false, error: "matches must contain 1 to 10 home/away/date entries" }, { status: 400 });
  }

  try {
    const recordedFixtures = await loadRecordedFixtures();
    const keys = [];
    let cursor;
    do {
      const page = await env.APPROVALS.list({ prefix: "match:", limit: 1000, cursor });
      keys.push(...(page.keys || []));
      cursor = page.list_complete ? undefined : page.cursor;
    } while (cursor);

    keys.sort((a,b)=>Number(b.name.startsWith('match:league:'))-Number(a.name.startsWith('match:league:')));
    const result = { ok: true, resentCount: 0, skippedCount: 0, results: [] };
    for (const requested of body.matches) {
      const requestedDate = normalizeMatchDate(requested?.date || "");
      if (!requestedDate) {
        result.skippedCount += 1;
        result.results.push({ home: requested?.home || "", away: requested?.away || "", status: "date_required" });
        continue;
      }
      const home = normalizeTeamIdentity(requested?.home || "");
      const away = normalizeTeamIdentity(requested?.away || "");
      if (!home || !away) {
        result.skippedCount += 1;
        result.results.push({ home: requested?.home || "", away: requested?.away || "", status: "invalid_match" });
        continue;
      }
      const resultItem = { home: requested.home, away: requested.away, date: requestedDate };
      if (requested.recoverCorrection === true) {
        const fixture = uniqueRecordedFixture(recordedFixtures, { ...resultItem, matchDate: requestedDate });
        let outcome = "recorded_fixture_not_unique";
        if (fixture) {
          try {
            const rows = await latestLeagueRows({ home: fixture.home, away: fixture.away, matchDate: fixture.date });
            const evidence = buildLeagueProposal(rows, recordedFixtures.scorerHistory);
            const correction = recordedLeagueCorrection(evidence, fixture, recordedFixtures.scorerHistory);
            outcome = approvalAllowed(correction)
              ? await publishLeagueRevision(correction, env, null, false, true)
              : "correction_not_verified";
          } catch {
            outcome = "correction_recovery_unavailable";
          }
        }
        if (outcome === "revised") result.resentCount += 1;
        else result.skippedCount += 1;
        result.results.push({ ...resultItem, status: outcome });
        continue;
      }
      let proposal = null;
      let proposalId = "";
      for (const entry of keys) {
        const id = await env.APPROVALS.get(entry.name);
        if (!id) continue;
        const raw = await env.APPROVALS.get("proposal:" + id);
        if (!raw) continue;
        const candidate = JSON.parse(raw);
        if (normalizeTeamIdentity(candidate.home) === home &&
            normalizeTeamIdentity(candidate.away) === away &&
            normalizeMatchDate(candidate.matchDate || "") === requestedDate) {
          proposal = candidate;
          proposalId = id;
          break;
        }
      }
      if (!proposal) {
        result.skippedCount += 1;
        result.results.push({ ...resultItem, status: "not_found" });
        continue;
      }
      if (!proposal.recordedResult && isRecordedFixture(recordedFixtures, requested.home, requested.away, requestedDate)) {
        result.skippedCount += 1;
        result.results.push({ ...resultItem, status: "already_in_data" });
        continue;
      }
      if (normalizeMatchDate(proposal.matchDate || "") !== requestedDate) {
        result.skippedCount += 1;
        result.results.push({ ...resultItem, status: "proposal_date_mismatch_or_missing", proposalId });
        continue;
      }
      const terminalStates = ["approved", "rejected", "dispatching", "superseded", "staging", "delivery_unknown"];
      if (terminalStates.includes(String(proposal.state || "").toLowerCase())) {
        result.skippedCount += 1;
        result.results.push({ ...resultItem, status: "already_" + proposal.state, proposalId });
        continue;
      }
      if (isLeague(proposal) && (!await deliveryReady(env.APPROVALS,proposal)||await terminalMarker(env.APPROVALS,proposal))) { result.skippedCount++; result.results.push({...resultItem,status:"stale_or_legacy_proposal",proposalId}); continue; }
      try {
        await sendApprovalMessage(proposal, env, {
          confirmation: proposal.state === "awaiting_confirmation"
        });
        result.resentCount += 1;
        result.results.push({ ...resultItem, status: "resent", proposalId });
      } catch (error) {
        result.skippedCount += 1;
        result.results.push({ ...resultItem, status: "send_failed", proposalId, error: error.message || String(error) });
      }
    }
    console.log(JSON.stringify({ event: "whatsapp_approval_manual_resend", ...result }));
    return Response.json(result);
  } catch (error) {
    console.error(JSON.stringify({ event: "whatsapp_approval_manual_resend_failed", error: error.message || String(error) }));
    return Response.json({ ok: false, error: error.message || String(error) }, { status: 502 });
  }
}

async function scanForCompletedMatches(env) {
  const summary = {
    checkedAt: new Date().toISOString(),
    itemCount: 0,
    matchCount: 0,
    targetCompetitionCode: String(env.COMPETITION_CODE || "nrfa_league_one").trim().toLowerCase(),
    competitionSkippedCount: 0,
    recordedFixtureCount: 0,
    alreadyRecordedCount: 0,
    correctionCount: 0,
    unverifiableDateCount: 0,
    terminalMatchCount: 0,
    proposalCount: 0,
    sentCount: 0,
    updatedCount: 0,
    duplicateCount: 0,
    incompleteCount: 0,
    nonStructuredItemCount: 0,
    statusCounts: {},
    terminalSamples: []
  };

  try {
    const response = await fetch(API_URL, { headers: { accept: "application/json" } });
    if (!response.ok) throw new Error("Structured API returned " + response.status);
    const data = await response.json();
    const recordedFixtures = await loadRecordedFixtures();
    summary.recordedFixtureCount = recordedFixtures.length;
    const items = Array.isArray(data.items) ? data.items : [];
    summary.itemCount = items.length;

    let groups = new Map();
    const firstSnapshots=[];
    let sequence = 0;
    for (const item of items) {
      const structured = item?.structured;
      if (!structured || !Array.isArray(structured.matches)) {
        summary.nonStructuredItemCount += 1;
        continue;
      }
      for (const match of structured.matches) {
        sequence += 1;
        summary.matchCount += 1;
        const competitionCode = String(
          match?.competitionCode || structured.competition?.code || ""
        ).trim().toLowerCase();
        if (competitionCode !== summary.targetCompetitionCode) {
          summary.competitionSkippedCount += 1;
          continue;
        }
        const status = String(match?.status || "(missing)").trim();
        summary.statusCounts[status] = (summary.statusCounts[status] || 0) + 1;

        if (structured.competition?.conflict === true || (match?.competitionCode && structured.competition?.code && String(match.competitionCode).toLowerCase() !== String(structured.competition.code).toLowerCase())) { summary.competitionSkippedCount += 1; continue; }
        if(!match)continue;
        if(!fixtureGroupKey(item,match))summary.unverifiableDateCount++;
        firstSnapshots.push({item,match,timestamp:Date.parse(item.sourceTimestamp||''),sequence});

      }
    }

    groups=new Map([...groupLeagueSnapshots(firstSnapshots)].map(([key,snapshots])=>[key,{snapshots}]));
    // Only supplement fixtures that were already present as terminal candidates on page one.
    const unresolved=new Set([...groups].filter(([,g])=>{const p=buildLeagueProposal(g.snapshots,recordedFixtures.scorerHistory);return p&&!p.scorerVerified}).map(([key])=>key));
    if(unresolved.size && data.nextCursor){
      const extra=await fetchLeagueSupplement(data);
      summary.supplementPages=extra.pages;summary.supplementStop=extra.stop;
      const extraSnapshots=[];
      if(["page_limit","cursor_end"].includes(extra.stop))for(const item of extra.items)for(const match of item?.structured?.matches??[]){
        const code=String(match?.competitionCode||item.structured.competition?.code||"").toLowerCase();
        if(code!==summary.targetCompetitionCode||item.structured.competition?.conflict===true||match?.competitionCode&&item.structured.competition?.code&&String(match.competitionCode).toLowerCase()!==String(item.structured.competition.code).toLowerCase())continue;
        if(match)extraSnapshots.push({item,match});
      }
      const regrouped=groupLeagueSnapshots([...firstSnapshots,...extraSnapshots]);
      for(const key of unresolved)if(regrouped.has(key))groups.set(key,{snapshots:regrouped.get(key)});
    }
    for (const group of groups.values()) {
      const terminalSnapshots = group.snapshots.filter(snapshot =>
        FINISHED_STATUS.test(String(snapshot.match.status || "").trim())
      );
      if (!terminalSnapshots.length) continue;
      summary.terminalMatchCount += 1;

      let proposal = buildLeagueProposal(group.snapshots,recordedFixtures.scorerHistory);
      if (!proposal) { summary.incompleteCount += 1; continue; }
      const latestTerminal=leagueFinalSnapshot(group.snapshots);
      const mergedMatch = { ...latestTerminal.match, homeTeam: proposal.home, awayTeam: proposal.away, homeScore: proposal.homeScore, awayScore: proposal.awayScore, events: group.snapshots.flatMap(s=>Array.isArray(s.match.events)?s.match.events:[]) };
      const status = String(mergedMatch.status);
      const oldShape=makeProposal(latestTerminal.item,latestTerminal.match);
      if(!oldShape)continue;
      proposal={...proposal,scorerFixtureKey:fixtureIdentity(proposal),analysisVersion:evidenceVersion(group.snapshots)};
      if (isRecordedFixture(recordedFixtures, proposal.home, proposal.away, proposal.matchDate)) {
        summary.alreadyRecordedCount += 1;
        const correction=recordedLeagueCorrection(proposal,uniqueRecordedFixture(recordedFixtures,proposal),recordedFixtures.scorerHistory);
        if(correction){
          summary.correctionCount++;
          const outcome=await publishLeagueRevision(correction,env);
          if(outcome==='sent'||outcome==='revised')summary.sentCount++;
          else summary.duplicateCount++;
        }
        continue;
      }
      const events = group.snapshots.flatMap(s=>Array.isArray(s.match.events)?s.match.events:[]);
      // Never convert missing/conflicting parsed scorer evidence into a forfeit.
      // Preserve the existing separate forfeit candidate path only for genuinely
      // scorer-free sources with no ambiguity beyond the absent goal list.
      if (env.FORFEIT_APPROVALS_ENABLED === "true" && !proposal.hasGoalEvidence && !leagueHasEarlierGoalEvidence(group.snapshots,proposal) && !events.some(e=>/^(goal|penalt|own)/i.test(String(e?.type??''))) && proposal.evidenceWarnings.every(x=>x==='score_mismatch')) {
        const signal = detectForfeit(mergedMatch, proposal.sourceText);
        if (signal && proposal.matchDate) {
          const explicit=explicitLeagueForfeit(latestTerminal);
          proposal = { ...oldShape, ...signal, explicit, reason:explicit?'official_forfeit_signal':'three_goal_result_without_scorers', goals:[], kind: "forfeit", matchKey: "forfeit:" + [normalizeTeamIdentity(proposal.home), normalizeTeamIdentity(proposal.away)].sort().join("|") + "|" + proposal.matchDate,
            reviewWarnings: [explicit ? "해당 경기의 명시적인 몰수 관련 API 근거 확인" : "3:0 또는 0:3, 득점자 없음 — 몰수승패 처리 후보"] };
        }
      }

      if (summary.terminalSamples.length < 5) {
        summary.terminalSamples.push({
          status,
          homeTeam: String(mergedMatch.homeTeam || ""),
          awayTeam: String(mergedMatch.awayTeam || ""),
          homeScore: mergedMatch.homeScore ?? null,
          awayScore: mergedMatch.awayScore ?? null,
          eventCount: events.length,
          scorerSource: proposal?.scorerSource || null,
          recordedInData: Boolean(proposal?.matchDate && isRecordedFixture(recordedFixtures, proposal.home, proposal.away, proposal.matchDate)),
          scorers: proposal ? proposal.goals.map(goal => goal.name) : []
        });
      }
      if (!proposal) {
        summary.incompleteCount += 1;
        continue;
      }
      if (!proposal.matchDate) {
        summary.unverifiableDateCount += 1;
        continue;
      }
      summary.proposalCount += 1;
      if (proposal.kind === "forfeit") {
        const key="match:"+proposal.matchKey;
        if(await env.APPROVALS.get(key)){summary.duplicateCount++;continue}
        const id=crypto.randomUUID();proposal={...proposal,id,createdAt:new Date().toISOString()};
        await env.APPROVALS.put("proposal:"+id,JSON.stringify(proposal),{expirationTtl:MAX_PROPOSAL_AGE_SECONDS});
        await env.APPROVALS.put(key,id,{expirationTtl:MAX_PROPOSAL_AGE_SECONDS});
        try{await sendApprovalMessage(proposal,env);summary.sentCount++}catch(error){await env.APPROVALS.delete("proposal:"+id);await env.APPROVALS.delete(key);throw error}
        continue;
      }
      const outcome=await publishLeagueRevision(proposal,env);
      if(outcome==="sent")summary.sentCount++;
      else if(outcome==="revised"){summary.sentCount++;summary.updatedCount++}
      else{summary.duplicateCount++;console.log(JSON.stringify({event:"league_scorer_revision_held",matchKey:proposal.matchKey,reason:outcome}))}

    }

    console.log(JSON.stringify({ event: "scorer_scan_summary", ...summary }));
    return summary;
  } catch (error) {
    console.error(JSON.stringify({
      event: "scorer_scan_failed",
      checkedAt: summary.checkedAt,
      itemCount: summary.itemCount,
      matchCount: summary.matchCount,
      error: error.message || String(error)
    }));
    throw error;
  }
}

function matchSnapshotKey(item, match, sequence) {
  const stableId = String(match.matchId || match.match_id || match.fixtureId || match.id || "").trim();
  if (stableId) return "id:" + normalize(stableId);

  const home = normalizeTeamIdentity(match.homeTeam);
  const away = normalizeTeamIdentity(match.awayTeam);
  const dateSource = String(match.dateText || item.sourceTimestamp || "").trim();
  const dayFirst = dateSource.match(/\b(\d{1,2})-(\d{1,2})-(\d{4})\b/);
  let day = "";
  if (dayFirst) {
    day = dayFirst[3] + "-" + dayFirst[2].padStart(2, "0") + "-" + dayFirst[1].padStart(2, "0");
  } else {
    const parsed = Date.parse(dateSource);
    day = Number.isFinite(parsed)
      ? new Date(parsed).toISOString().slice(0, 10)
      : String(item.sourceTimestamp || "").slice(0, 10);
  }
  if (!home || !away || !day) {
    return "snapshot:" + String(item.rawUpdateId || item.sourceMessageId || sequence);
  }
  // API posts can reverse the displayed home/away order for the same fixture.
  // Group by an unordered pair; makeProposal keeps the latest final snapshot's orientation.
  return [home, away].sort().join("|") + "|" + day;
}

function normalizeTeamIdentity(value) {
  const team = normalize(value)
    .replace(/\b(?:fc|sc|afc|club|football)\b/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  if (team === "chibavi rs") return "chibavi real stars";
  return team;
}

function snapshotEventKey(event) {
  const players = (Array.isArray(event.players) ? event.players : [])
    .map(player => [
      normalize(player?.name || ""),
      normalize(player?.role || ""),
      String(player?.count ?? ""),
      Boolean(player?.ownGoal || player?.isOwnGoal)
    ].join(":"))
    .sort()
    .join(",");
  return [
    String(event.type || "").toLowerCase(),
    normalize(event.team || ""),
    String(event.minuteText || event.minute || ""),
    players
  ].join("|");
}

function approvalDetailsSignature(proposal) {
  return JSON.stringify({
    home: proposal.home || "",
    away: proposal.away || "",
    matchDate: proposal.matchDate || "",
    homeScore: proposal.homeScore ?? null,
    awayScore: proposal.awayScore ?? null,
    goals: proposal.goals || [],
    needsReview: Boolean(proposal.needsReview),
    reviewWarnings: proposal.reviewWarnings || []
  });
}

function parseResultTextScorers(text, home, away, homeScore, awayScore) {
  if (!text) return null;
  const clean = String(text)
    .replace(/(\d)\uFE0F?\u20E3/g, "$1")
    .replace(/\\?\*/g, "");
  const lines = clean.split(/\r?\n/);
  const matchLine = /^\s*(.+?)\s+(\d+)\s*[-–:]\s*(\d+)\s+(.+?)\s*$/;
  let names = null;

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i].replace(/\s+@.*$/, "").trim();
    const match = line.match(matchLine);
    if (!match) continue;
    if (normalizeTeamIdentity(match[1]) !== normalizeTeamIdentity(home) ||
        normalizeTeamIdentity(match[4]) !== normalizeTeamIdentity(away) ||
        Number(match[2]) !== homeScore || Number(match[3]) !== awayScore) continue;

    const following = [];
    for (let j = i + 1; j < lines.length; j++) {
      const next = lines[j].trim();
      if (!next || next.startsWith("#") || matchLine.test(next)) break;
      following.push(next.replace(/[()\[\]]/g, ""));
    }
    names = following.join(",");
    break;
  }
  if (names == null) return null;

  // This API result omitted punctuation between two Raiply scorers:
  // "Jasan Zimba Limbani Kamanga". Preserve the two known names rather than
  // treating the full string as one scorer.
  names = names.replace(/\b(Jasan\s+Zimba)\s+(Limbani\s+Kamanga)\b/i, "$1, $2");

  const parsed = [];
  for (const raw of names.split(/[,;]+/)) {
    let token = raw.trim().replace(/^[-\s]+|[-\s]+$/g, "");
    if (!token) continue;
    let count = 1;
    const suffix = token.match(/\s*(?:[×xX]\s*(\d+)|\((\d+)\s*(?:goals?|골)?\))\s*$/i);
    if (suffix) {
      count = Number(suffix[1] || suffix[2]);
      token = token.slice(0, suffix.index).trim();
    } else if (/\bbrace\b/i.test(token)) {
      count = 2;
      token = token.replace(/\bbrace\b/ig, "").trim();
    } else if (/\bhat[ -]?trick\b/i.test(token)) {
      count = 3;
      token = token.replace(/\bhat[ -]?trick\b/ig, "").trim();
    }
    if (!/[A-Za-z]{2}/.test(token) || !Number.isInteger(count) || count < 1 || count > 9) continue;
    parsed.push({ name: token, count, ownGoal: false });
  }
  if (!parsed.length) return null;

  const expectedTotal = homeScore + awayScore;
  const listedTotal = parsed.reduce((sum, scorer) => sum + scorer.count, 0);
  // Do not infer a brace from the team score alone. If the source list is incomplete,
  // use structured goal events instead; any remaining score mismatch stays reviewable.
  if (listedTotal !== expectedTotal) return null;

  let homeRemaining = homeScore;
  const assigned = [];
  for (const scorer of parsed) {
    if (homeRemaining > 0 && scorer.count <= homeRemaining) {
      assigned.push({ side: "home", ...scorer });
      homeRemaining -= scorer.count;
    } else if (homeRemaining === 0) {
      assigned.push({ side: "away", ...scorer });
    } else {
      // A multi-goal entry crossing the home/away score boundary needs roster data.
      return null;
    }
  }
  const assignedHome = assigned.filter(goal => goal.side === "home").reduce((sum, goal) => sum + goal.count, 0);
  const assignedAway = assigned.filter(goal => goal.side === "away").reduce((sum, goal) => sum + goal.count, 0);
  return assignedHome === homeScore && assignedAway === awayScore ? assigned : null;
}

function parseKoreanResultScorers(text, matchIndex, homeScore, awayScore) {
  if (!text) return null;
  const clean = String(text)
    .replace(/(\d)\uFE0F?\u20E3/g, "$1")
    .replace(/\\?\*/g, "");
  const lines = clean.split(/\r?\n/);
  const scoreLine = /^\s*(.+?)\s+(\d+)\s*[-–:]\s*(\d+)\s+(.+?)\s*$/;
  const rows = [];
  for (let i = 0; i < lines.length; i++) {
    const match = lines[i].trim().match(scoreLine);
    if (!match || !/[가-힣]/.test(match[1]) || !/[가-힣]/.test(match[4])) continue;
    rows.push({ lineIndex: i, homeScore: Number(match[2]), awayScore: Number(match[3]) });
  }
  let row = Number.isInteger(matchIndex) ? rows[matchIndex] : null;
  if (!row || row.homeScore !== homeScore || row.awayScore !== awayScore) {
    const candidates = rows.filter(item =>
      item.homeScore === homeScore && item.awayScore === awayScore
    );
    if (candidates.length !== 1) return null;
    row = candidates[0];
  }

  const scorerLines = [];
  for (let i = row.lineIndex + 1; i < lines.length; i++) {
    const line = lines[i].trim();
    if (!line || line.startsWith("#") || scoreLine.test(line)) break;
    scorerLines.push(line.replace(/[()\[\]]/g, ""));
  }
  const parsed = [];
  for (const raw of scorerLines.join(",").split(/[,;]+/)) {
    let name = raw.trim().replace(/^[-\s]+|[-\s]+$/g, "");
    if (!name) continue;
    let count = 1;
    const suffix = name.match(/\s*(?:[×xX]\s*(\d+)|\((\d+)\s*골?\))\s*$/i);
    if (suffix) {
      count = Number(suffix[1] || suffix[2]);
      name = name.slice(0, suffix.index).trim();
    } else if (/\b해트트릭\b/.test(name)) {
      count = 3;
      name = name.replace(/\b해트트릭\b/g, "").trim();
    } else if (/\b두\s*골\b/.test(name)) {
      count = 2;
      name = name.replace(/\b두\s*골\b/g, "").trim();
    }
    if (!/[가-힣]/.test(name) || !Number.isInteger(count) || count < 1 || count > 9) continue;
    parsed.push({ name, count });
  }
  return parsed.length ? parsed : null;
}

function normalizeMatchDate(value) {
  const text = String(value || "").trim();
  const dayFirst = text.match(/\b(\d{1,2})-(\d{1,2})-(\d{4})\b/);
  if (dayFirst) {
    return dayFirst[3] + "-" + dayFirst[2].padStart(2, "0") + "-" + dayFirst[1].padStart(2, "0");
  }
  const iso = text.match(/\b(\d{4})-(\d{2})-(\d{2})\b/);
  if (iso) return iso[1] + "-" + iso[2] + "-" + iso[3];
  const parsed = Date.parse(text);
  return Number.isFinite(parsed) ? new Date(parsed).toISOString().slice(0, 10) : "";
}

async function loadRecordedFixtures() {
  const response = await fetch("https://raw.githubusercontent.com/Chizumulu/UTD/main/data.js", {
    headers: { accept: "text/plain" }
  });
  if (!response.ok) throw new Error("Could not load data.js (" + response.status + "); refusing to send approval messages");
  const source = await response.text();
  const fixtures=recordedLeagueResults(source);
  if(!fixtures.length)throw new Error("No scored fixtures parsed from data.js; refusing to send approval messages");
  fixtures.scorerHistory=historicalScorerIndex(source,fixtures);
  return fixtures;
}

function uniqueRecordedFixture(fixtures,proposal){
 const matches=fixtures.filter(f=>isRecordedFixture([f],proposal.home,proposal.away,proposal.matchDate));
 return matches.length===1?matches[0]:null;
}

function isRecordedFixture(fixtures, home, away, date) {
  const wantedDate = normalizeMatchDate(date);
  const wantedTeams = [teamKey(home), teamKey(away)].sort().join("|");
  if (!wantedDate || !wantedTeams.replace(/\|/g, "")) return false;
  return fixtures.some(fixture =>
    fixture.date === wantedDate &&
    [teamKey(fixture.home), teamKey(fixture.away)].sort().join("|") === wantedTeams
  );
}

function makeProposal(item, match) {
  if (!match || !FINISHED_STATUS.test(String(match.status || "").trim())) return null;
  const home = String(match.homeTeam || "").trim();
  const away = String(match.awayTeam || "").trim();
  if (match.homeScore == null || match.awayScore == null) return null;
  const homeScore = Number(match.homeScore);
  const awayScore = Number(match.awayScore);
  if (!home || !away || !Number.isInteger(homeScore) || !Number.isInteger(awayScore) || homeScore < 0 || awayScore < 0) return null;

  const goals = [];
  const reviewWarnings = [];
  const quality = String(match.quality || match.dataQuality || "").trim().toLowerCase();
  const hasConflict =
    match.conflict === true ||
    match.hasConflict === true ||
    (Array.isArray(match.conflicts) && match.conflicts.length > 0) ||
    ["conflict", "conflicted", "needs_review", "review"].includes(quality);
  if (hasConflict) {
    reviewWarnings.push("API가 경기 데이터 충돌 또는 검토 필요 상태로 표시함");
  }
  const textGoals = parseResultTextScorers(
    item.latestObservation?.text || item.korean?.text || "",
    home,
    away,
    homeScore,
    awayScore
  );
  if (textGoals) {
    goals.push(...textGoals);
  } else {
    const seenGoals = new Map();
    for (const event of match.events || []) {
      const eventType = String(event.type || "").toLowerCase();
      const players = Array.isArray(event.players) ? event.players.filter(Boolean) : [];
      const explicitScorers = players.filter(player =>
        /scorer|own[ _-]?goal/i.test(String(player.role || "")) ||
        player.ownGoal === true || player.isOwnGoal === true
      );
      const isGoalEvent = /^(goal|penalt|own)/i.test(eventType) || explicitScorers.length > 0;
      if (!isGoalEvent) continue;
  
      if (eventType.startsWith("penalt")) {
        const outcome = normalize(event.outcome || event.result || event.status || "");
        const confirmedScorer = explicitScorers.length > 0;
        if (!confirmedScorer && !/goal|scor|convert|successful/.test(outcome)) {
          reviewWarnings.push("페널티 이벤트의 득점 여부 확인 필요");
          continue;
        }
      }
  
      // Match the live card: scorer roles win; otherwise a goal event contributes its first
      // non-assist player. Do not count every participant in an event as a scorer.
      let scorerPlayers = explicitScorers.length
        ? explicitScorers
        : players.filter(player => !/assist/i.test(String(player.role || ""))).slice(0, 1);
      if (!scorerPlayers.length) {
        reviewWarnings.push("득점 이벤트에 득점자 정보가 없음");
        continue;
      }
  
      let side = teamSide(event.team, home, away);
      if (!side && (event._side === "home" || event._side === "away")) {
        side = event._side;
        const sourceHome = normalizeTeamIdentity(event._snapshotHome || "");
        const sourceAway = normalizeTeamIdentity(event._snapshotAway || "");
        if (sourceHome && sourceAway &&
            sourceHome === normalizeTeamIdentity(away) &&
            sourceAway === normalizeTeamIdentity(home)) {
          side = side === "home" ? "away" : "home";
        }
      }
      if (!side) {
        reviewWarnings.push("득점 이벤트의 팀을 확인할 수 없음");
        continue;
      }
  
      for (const player of scorerPlayers) {
        const name = String(player.name || "").replace(/\s*[×xX]\s*\d+\s*$/, "").trim();
        const inlineCount = String(player.name || "").match(/[×xX]\s*(\d+)\s*$/);
        const count = Math.max(Number(player.count || 1), inlineCount ? Number(inlineCount[1]) : 1);
        if (!name || !Number.isInteger(count) || count < 1 || count > 9) {
          reviewWarnings.push("득점자 이름 또는 득점 횟수가 올바르지 않음");
          continue;
        }
        const minute = String(event.minuteText || event.minute || "").trim();
        const minuteMatch = minute.match(/(\d+)\s*(?:\+\s*(\d+))?/);
        const minuteKey = minuteMatch
          ? (minuteMatch[2] ? minuteMatch[1] + "+" + minuteMatch[2] : minuteMatch[1])
          : minute;
        const ownGoal = Boolean(player.ownGoal || player.isOwnGoal ||
          /own[ _-]?goal/i.test(String(player.role || "")) || event.ownGoal);
        const normalizedName = normalizeScorerName(name);
        const duplicate = Array.from(seenGoals.values()).find(goal =>
          goal.side === side && goal.minuteKey === minuteKey &&
          similarScorerNames(normalizeScorerName(goal.name), normalizedName)
        );
        if (duplicate) {
          duplicate.count = Math.max(duplicate.count, count);
          duplicate.ownGoal = duplicate.ownGoal || ownGoal;
        } else {
          const goal = { side, name, count, minute, minuteKey, ownGoal };
          seenGoals.set(seenGoals.size, goal);
        }
      }
    }
    goals.push(...seenGoals.values());
    for (const goal of goals) {
      delete goal.minuteKey;
    }
  
  
  }

  const translatedNames = parseKoreanResultScorers(
    item.korean?.text || "",
    Number.isInteger(match.index) ? match.index : null,
    homeScore,
    awayScore
  );
  if (translatedNames && translatedNames.length === goals.length &&
      translatedNames.every((translated, index) => translated.count === goals[index].count)) {
    goals.forEach((goal, index) => { goal.nameKo = translatedNames[index].name; });
  }

  const homeCount = goals.filter(g => g.side === "home").reduce((n, g) => n + g.count, 0);
  const awayCount = goals.filter(g => g.side === "away").reduce((n, g) => n + g.count, 0);
  if (homeCount !== homeScore || awayCount !== awayScore) {
    reviewWarnings.push("득점자 합계 " + homeCount + "-" + awayCount + "가 최종 점수 " + homeScore + "-" + awayScore + "와 다름");
  }

  const matchDate = normalizeMatchDate(match.dateText || "");
  const sourceId = String(item.rawUpdateId || item.sourceMessageId || "");
  const stableMatchId = String(match.matchId || match.match_id || match.fixtureId || match.id || "").trim();
  const dateSource = String(match.dateText || item.sourceTimestamp || "");
  const parsedDate = Date.parse(dateSource);
  const matchDay = Number.isFinite(parsedDate) ? new Date(parsedDate).toISOString().slice(0, 10) : dateSource.slice(0, 10);
  if (!stableMatchId && !match.dateText) {
    reviewWarnings.push("경기 고유 ID와 경기 날짜가 없어 경기 식별 확인 필요");
  }
  const matchKey = stableMatchId
    ? "id:" + stableMatchId.toLowerCase()
    : normalize(home) + "|" + normalize(away) + "|" + matchDay;
  return {
    sourceId,
    matchKey,
    matchDate,
    home,
    away,
    homeScore,
    awayScore,
    goals,
    scorerSource: textGoals ? "result_text" : "structured_events",
    needsReview: reviewWarnings.length > 0,
    reviewWarnings,
    sourceText: String(item.latestObservation?.text || "").slice(0, 1800)
  };
}

function normalizeScorerName(value) {
  return String(value || "").toLowerCase().replace(/[×x]\s*\d+\s*$/i, "")
    .replace(/[^a-z]/g, "").replace(/h/g, "");
}

function scorerEditDistance(a, b) {
  const row = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    let previous = row[0];
    row[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const old = row[j];
      row[j] = Math.min(row[j] + 1, row[j - 1] + 1, previous + (a[i - 1] === b[j - 1] ? 0 : 1));
      previous = old;
    }
  }
  return row[b.length];
}

function similarScorerNames(a, b) {
  if (!a || !b) return false;
  if (a === b) return true;
  const min = Math.min(a.length, b.length), max = Math.max(a.length, b.length);
  if (min < 5) return false;
  const tolerance = max >= 14 ? 4 : max >= 10 ? 3 : max >= 7 ? 2 : 1;
  return max - min <= tolerance && scorerEditDistance(a, b) <= tolerance;
}

function teamSide(value, home, away) {
  const candidate = teamTokens(value);
  const h = teamTokens(home);
  const a = teamTokens(away);
  if (!candidate.length) return null;
  const hm = candidate.every(t => h.includes(t)) || h.every(t => candidate.includes(t));
  const am = candidate.every(t => a.includes(t)) || a.every(t => candidate.includes(t));
  if (hm === am) return null;
  return hm ? "home" : "away";
}

function teamTokens(value) {
  return normalizeTeamIdentity(value).split(" ").filter(Boolean);
}

function normalize(value) {
  return String(value || "").normalize("NFKD").toLowerCase()
    .replace(/[^a-z0-9]+/g, " ").trim().replace(/\s+/g, " ");
}

async function sendApprovalMessage(proposal, env, { confirmation = false } = {}) {
  if (proposal.kind === "lineup") return sendLineupApproval(proposal, env, confirmation);
  const base = env.WHATSAPP_GRAPH_URL;
  if (!base || !env.WHATSAPP_PHONE_NUMBER_ID || !env.WHATSAPP_ACCESS_TOKEN ||
      !env.WHATSAPP_ADMIN_WA_ID || !env.WHATSAPP_TEMPLATE_NAME) {
    throw new Error("WhatsApp settings are incomplete");
  }
  const homeScorers = proposal.kind === "forfeit" ? (proposal.homeScore === 3 ? "몰수승 후보 (득점자 없음)" : "몰수패 후보 (득점자 없음)") : proposal.competition === "faCup2627" && !proposal.goals.some(g=>g.side==="home") ? "수집 대상 아님" : formatScorersForMessage(proposal.goals, "home");
  const awayScorers = proposal.kind === "forfeit" ? (proposal.awayScore === 3 ? "몰수승 후보 (득점자 없음)" : "몰수패 후보 (득점자 없음)") : proposal.competition === "faCup2627" && !proposal.goals.some(g=>g.side==="away") ? "수집 대상 아님" : formatScorersForMessage(proposal.goals, "away");
  const actions = confirmation ? ["confirm", "hold", "reject"] : ["approve", "hold", "reject"];
  const buttons = await Promise.all(
    actions.map(async (action, index) => ({
      type: "button",
      sub_type: "quick_reply",
      index: String(index),
      parameters: [{ type: "payload", payload: await signedPayload(proposal.id, action, env) }]
    }))
  );
  const correctionText=proposal.recordedResult?'[기록 정정 후보] 기존 '+proposal.recordedResult.homeScore+'–'+proposal.recordedResult.awayScore+(proposal.recordedResult.forfeit?' (몰수)':'')+' / API ':'';
  const matchText = correctionText + (proposal.reanalysisMethod ? "[재분석 결과] " : "") + (proposal.kind === "forfeit" ? "[몰수 판정 후보] " : "") + (proposal.competition === "faCup2627" ? "[FA컵] " : "") + proposal.home + " " + proposal.homeScore + "–" + proposal.awayScore + " " + proposal.away;
  const reviewText = proposal.needsReview
    ? "⚠️ 확인 필요: " + proposal.reviewWarnings.join(" / ") + "\n"
    : "";
  const priorScorers=proposal.recordedResult?'기존 득점자: 홈 '+(proposal.recordedResult.scorersHome??'미기록').slice(0,140)+' / 원정 '+(proposal.recordedResult.scorersAway??'미기록').slice(0,140)+'\n':'';
  const confirmationText = confirmation
    ? "⚠️ 2차 확인: 아래 승인 버튼을 다시 눌러야 GitHub 반영이 진행됩니다.\n"
    : "";
  const response = await fetch(base.replace(/\/$/, "") + "/" +
    encodeURIComponent(env.WHATSAPP_PHONE_NUMBER_ID) + "/messages", {
    method: "POST",
    headers: {
      authorization: "Bearer " + env.WHATSAPP_ACCESS_TOKEN,
      "content-type": "application/json"
    },
    body: JSON.stringify({
      messaging_product: "whatsapp",
      to: env.WHATSAPP_ADMIN_WA_ID,
      type: "template",
      template: {
        name: env.WHATSAPP_TEMPLATE_NAME,
        language: { code: env.WHATSAPP_TEMPLATE_LANGUAGE || "ko" },
        components: [
          {
            type: "body",
            parameters: [
              { type: "text", text: sanitizeTemplateText(confirmationText + reviewText + matchText + '\n' + priorScorers) },
              { type: "text", text: sanitizeTemplateText(homeScorers.slice(0, 900)) },
              { type: "text", text: sanitizeTemplateText(awayScorers.slice(0, 900)) },
              { type: "text", text: sanitizeTemplateText(proposal.id) }
            ]
          },
          ...buttons
        ]
      }
    })
  });
  if (!response.ok) throw new Error("WhatsApp send failed: " + response.status + " " + (await response.text()).slice(0, 500));
}

function sanitizeTemplateText(value) {
  return String(value == null ? "" : value)
    .replace(/\s+/g, " ")
    .trim();
}

function formatScorersForMessage(goals, side) {
  const byPlayer = new Map();
  for (const goal of goals.filter(item => item.side === side)) {
    const name = String(goal.name || "").trim();
    if (!name) continue;
    const key = name.toLowerCase() + "|" + Boolean(goal.ownGoal);
    const current = byPlayer.get(key) || {
      name,
      nameKo: String(goal.nameKo || "").trim(),
      count: 0,
      ownGoal: Boolean(goal.ownGoal), provisional: Boolean(goal.provisional)
    };
    if (!current.nameKo && goal.nameKo) current.nameKo = String(goal.nameKo).trim();
    current.count += Number(goal.count || 1);
    current.provisional = current.provisional || Boolean(goal.provisional);
    byPlayer.set(key, current);
  }
  return Array.from(byPlayer.values(), player => {
    const suffix = player.count > 1 ? " " + player.count + "골" : " 1골";
    const bilingualName = player.nameKo
      ? player.name + " (" + player.nameKo + ")"
      : player.name;
    return bilingualName + suffix + (player.ownGoal ? " (자책골)" : "") + (player.provisional ? " (잠정)" : "");
  }).join("\n") || "없음";
}

// Immutable proposal IDs: a previous button never approves changed details.
// KV is eventually consistent; these are conservative read-back guards, not
// an atomic distributed transaction or exactly-once delivery guarantee.
const leagueLocks=new Set();
async function publishLeagueRevision(proposal,env,providedInventory=null,internalReanalysis=false,recoverLegacyCorrection=false){
 const fixture=identity(proposal);
 if(!fixture||proposal.matchKey!==fixture)return "invalid_fixture_identity";
 const key="match:"+fixture,kv=env.APPROVALS;
 if(!internalReanalysis&&leagueLocks.has(key))return "local_scan_busy";
 if(internalReanalysis&&!leagueLocks.has(key))return "reanalysis_lock_missing";
 if(!internalReanalysis)leagueLocks.add(key);
 try{
  const inventory=providedInventory??await loadInventory(kv);
  const r=resolveHistory(inventory,proposal);
  if(r.held)return r.held;
  const {currentId,history}=r;
  let existing=r.current;
  if(existing){
   const external=await terminalMarker(kv,existing);
   if(external==='marker_conflict'||external==='dispatch_uncertain')return external;
   if(external==='approved')return "terminal";
   if(external==='rejected'&&existing.state!=='rejected')return "rejection_write_uncertain";
   if(existing.scorerEvidenceVersion===2&& !await deliveryReady(kv,existing)&&!(existing.deliveryRequired!==true&&(existing.state==="rejected"||existing.recordedResult&&existing.matchKey===fixture&&["pending","held","awaiting_confirmation"].includes(existing.state??"pending"))))return "delivery_unknown";
  }
  let decision;
  if(recoverLegacyCorrection){
   const recoverable=existing?.scorerEvidenceVersion===2&&existing.deliveryRequired!==true&&existing.state==='awaiting_confirmation'&&
    existing.matchKey===fixture&&existing.recordedResult&&approvalAllowed(existing)&&approvalAllowed(proposal)&&
    sameRecordedResult(existing.recordedResult,proposal.recordedResult)&&scorerFingerprint(existing)===scorerFingerprint(proposal);
   if(!recoverable)return 'no_matching_legacy_confirmation';
   decision='replace';
  }else if(internalReanalysis){
   decision=existing?.state==="rejected"&&proposal.previousRejectedId===existing.id&&proposal.reanalysisMethod&&scorerFingerprint(existing)!==scorerFingerprint(proposal)?"replace":"reanalysis_stale";
  }else{decision=revisionDecision(existing,proposal);}
  if(!["new","replace"].includes(decision)){
   // Capture the old checkpoint before its 14-day keys can expire. No TTL on
   // this compact season-scoped safety marker. No automatic pruning.
   if(existing&&existing.scorerEvidenceVersion!==2&&!history&&await unchanged(kv,r.checked)){
    await kv.put(r.hkey,JSON.stringify(legacyCheckpoint(existing)));
   }
   return decision;
  }
  const rejected=[...new Set([...(history?.rejectedFingerprints??[]),...(existing?.rejectedFingerprints??[]),...(existing?.state==="rejected"?[scorerFingerprint(existing)]:[])])];
  const ancestors=[...new Set([...r.ancestors,...(currentId?[currentId]:[])])];
  if(rejected.length>12||ancestors.length>12)return "revision_limit";
  if(rejected.includes(scorerFingerprint(proposal)))return "rejected_repeat";
  const id=crypto.randomUUID(),opts={expirationTtl:MAX_PROPOSAL_AGE_SECONDS};
  const next={...proposal,id,createdAt:new Date().toISOString(),deliveryRequired:true,ancestorIds:ancestors,rejectedFingerprints:rejected,previousProposalId:currentId};
  if(existing?.state==='held')next.state='held';
  next.reanalysisAttempts=existing?.reanalysisAttempts??0;
  if(existing?.state==="rejected")next.reanalysisMethod=proposal.reanalysisMethod??"new_source_crosscheck";
  delete next.previousRejectedId;
  const reserve=JSON.stringify(checkpoint(next,existing,history,ancestors,rejected));
  if(!await unchanged(kv,r.checked))return "revision_race_held";
  // Persistent reservation BEFORE any mutable pointer or outbound message.
  // Do not overwrite it with a second phase in the same invocation: KV has
  // a per-key write rate limit. Distinct immutable marker keys record outcomes.
  await kv.put(r.hkey,reserve);
  if(await kv.get(r.hkey)!==reserve)return "reservation_readback_failed";
  await kv.put("proposal:"+id,JSON.stringify(next),opts);
  if(await kv.get("proposal:"+id)!==JSON.stringify(next))return "proposal_readback_failed";
  const expected=new Map(r.checked);expected.set(r.hkey,reserve);
  if(!await unchanged(kv,expected))return "revision_race_held";
  await kv.put(key,id,opts);
  if(await kv.get(key)!==id||await kv.get(r.hkey)!==reserve)return "pointer_readback_failed";
  if(existing&&existing.state!=="rejected"){
   await kv.put("proposal:"+currentId,JSON.stringify({...existing,state:"superseded",supersededFromState:existing.state??"pending",supersededBy:id}),opts);
  }
  if(await kv.get(key)!==id||await kv.get(r.hkey)!==reserve)return "pointer_readback_failed";
  // If any operation after reservation fails, the next scan holds instead
  // of allocating a new id. Even a crash after Meta accepts is not retried.
  await sendApprovalMessage(next,env);
  await kv.put("league-delivery:"+id,makeMarker(id,fixture,"sent"));
  if(!await deliveryReady(kv,next))return "delivery_readback_failed";
  console.log(JSON.stringify({event:"whatsapp_approval_sent",matchKey:fixture,proposalId:id,previousProposalId:currentId,scorerVerified:proposal.scorerVerified}));
  return currentId?"revised":"sent";
 }finally{if(!internalReanalysis)leagueLocks.delete(key)}
}

async function latestLeagueRows(p){
 const first=await fetch(API_URL,{headers:{accept:'application/json'},redirect:'error',signal:AbortSignal.timeout(8000)});
 if(!first.ok)throw Error('reanalysis_api_failed');
 const data=await first.json(),extra=await fetchLeagueSupplement(data);
 if(!['cursor_end','page_limit'].includes(extra.stop))throw Error('reanalysis_pages_incomplete');
 return groupLeagueSnapshots(sourceRows([...(data.items??[]),...extra.items])).get(fixtureIdentity(p))??[];
}


async function sendReanalysisStatus(p,env,text){
 // User just clicked a quick-reply, opening a service conversation.
 // No new template or active button is needed for a no-result notice.
 if(!env.WHATSAPP_GRAPH_URL||!env.WHATSAPP_PHONE_NUMBER_ID||!env.WHATSAPP_ACCESS_TOKEN||!env.WHATSAPP_ADMIN_WA_ID)return;
 const r=await fetch(env.WHATSAPP_GRAPH_URL.replace(/\/$/,'')+'/'+encodeURIComponent(env.WHATSAPP_PHONE_NUMBER_ID)+'/messages',{
  method:'POST',headers:{authorization:'Bearer '+env.WHATSAPP_ACCESS_TOKEN,'content-type':'application/json'},
  body:JSON.stringify({messaging_product:'whatsapp',to:env.WHATSAPP_ADMIN_WA_ID,type:'text',text:{body:p.home+' '+p.homeScore+'–'+p.awayScore+' '+p.away+'\n'+text}})
 });
 if(!r.ok)throw Error('reanalysis_status_send_failed');
}
// All new proposals use the canonical KV safety path.
async function publishFocusedProposal(p,rows,env){
 const canonical=identity(p);if(!canonical)return "invalid_fixture_identity";
 return publishLeagueRevision({...p,matchKey:canonical},env);
}
async function reanalyzeRejected(p,env){
 let sending=false;
 try{
  if(p.reanalysisLimitReached){
   sending=true;
   await sendReanalysisStatus(p,env,'즉시 재분석 2회 완료. 동일 오답은 재전송하지 않고 새로운 정정 근거만 감시합니다.');
   return;
  }
  const [rows,recorded]=await Promise.all([latestLeagueRows(p),loadRecordedFixtures()]);
  const fixture=uniqueRecordedFixture(recorded,p);
  const candidate=rows.length&&(p.recordedResult||!isRecordedFixture(recorded,p.home,p.away,p.matchDate))?alternateAnalysis(rows,p,recorded.scorerHistory):null;
  const next=p.recordedResult?recordedLeagueCorrection(candidate,fixture,recorded.scorerHistory):candidate;
  const key=identity(p),inv=await loadInventory(env.APPROVALS);
  const r=resolveHistory(inv,{...p,matchKey:key});
  if(r.held||r.currentId!==p.id||r.current?.state!=='rejected'||!await unchanged(env.APPROVALS,r.checked))return;
  if(next&&identity(next)===key){
   sending=true;
   const outcome=await publishLeagueRevision({...next,matchKey:key,previousRejectedId:p.id,analysisVersion:evidenceVersion(rows)},env,inv,true);
   if(outcome==="revised")return;
   sending=false;
  }
  sending=true;
  await sendReanalysisStatus(p,env,'재분석 결과: 더 정확한 득점자 명단을 확정할 근거가 부족합니다. 기존 오답은 다시 보내지 않으며 새 정정 자료를 감시합니다.');
 }catch{
  console.warn(JSON.stringify({event:'league_reanalysis_held',proposalId:p.id,reason:'reanalysis_unavailable_or_effect_uncertain'}));
  if(!sending)await sendReanalysisStatus(p,env,'재분석 자료를 가져오지 못했습니다. 거절한 제안은 유지됩니다.').catch(()=>{});
 }
}

async function handleAction(payload, env) {
  const match = String(payload).match(/^(approve|confirm|reject|hold):([0-9a-f-]{36}):([0-9a-f]{64})$/i);
  if (!match) return;
  const [, action, id, signature] = match;
  const selected = action.toLowerCase();
  if (!constantTimeEqual(signature, await sign(id + ":" + selected, env.APPROVAL_SIGNING_SECRET || ""))) return;

  const key = "proposal:" + id;
  const raw = await env.APPROVALS.get(key);
  if (!raw) { console.warn(JSON.stringify({event:"approval_callback_blocked",proposalId:id,action:selected,reason:"proposal_missing"})); return; }
  const proposal = JSON.parse(raw);
  const blocked = reason => { if (isLeague(proposal)) console.warn(JSON.stringify({event:"league_scorer_approval_blocked",proposalId:id,action:selected,reason})); };
  if (["approved", "rejected", "dispatching", "superseded", "staging", "delivery_unknown"].includes(proposal.state)) { blocked("terminal_or_inflight_state"); return; }
  const league = isLeague(proposal);
  const fixture=league?identity(proposal):null;
  if(league&&!fixture){blocked("fixture_identity_missing");return;}
  const lockKey = league ? "match:"+fixture : null;
  if (lockKey && leagueLocks.has(lockKey)) { blocked("fixture_locked"); return; }
  if (lockKey) leagueLocks.add(lockKey);
  try {
  if(league){
    const r=resolveHistory(await loadInventory(env.APPROVALS),{...proposal,matchKey:fixture});
    if(r.held){blocked("history_held");return;}
    if(r.currentId!==id){blocked("proposal_not_current");return;}
    if(r.raw!==raw||!await unchanged(env.APPROVALS,r.checked)){blocked("kv_snapshot_changed");return;}
    if(await terminalMarker(env.APPROVALS,proposal)){blocked("terminal_marker");return;}
    if(proposal.scorerEvidenceVersion===2&&!await deliveryReady(env.APPROVALS,proposal)&&!(proposal.deliveryRequired!==true&&["hold","reject"].includes(selected))){
      blocked(proposal.recordedResult&&proposal.deliveryRequired!==true?"correction_requires_safe_revision":"delivery_not_ready");
      if(proposal.deliveryRequired!==true&&!proposal.recordedResult&&selected==="approve"&&approvalAllowed(proposal)){
        try{
          const recorded=await loadRecordedFixtures();
          if(await env.APPROVALS.get(key)===raw&&await unchanged(env.APPROVALS,r.checked)&&isRecordedFixture(recorded,proposal.home,proposal.away,proposal.matchDate))
            await sendReanalysisStatus(proposal,env,"이미 기록된 경기입니다. 기록 정정 알림에서 다시 확인해 주세요.");
        }catch{blocked("legacy_recorded_fixture_notice_unavailable");}
      }
      return;
    }
    // A legacy button may be acted on before the next scheduled scan.
    // Persist its fixture checkpoint before changing the old TTL-limited record.
    if(proposal.deliveryRequired!==true&&!r.history&&["reject","hold"].includes(selected)){
      const archived=JSON.stringify(legacyCheckpoint(proposal));
      await env.APPROVALS.put(r.hkey,archived);
      if(await env.APPROVALS.get(r.hkey)!==archived||await env.APPROVALS.get(key)!==raw)return;
    }
  }

  if (selected === "hold") {
    proposal.state = "held";
    proposal.lastActionAt = new Date().toISOString();
    await env.APPROVALS.put(key, JSON.stringify(proposal), { expirationTtl: MAX_PROPOSAL_AGE_SECONDS });
    return;
  }
  if (selected === "reject") {
    proposal.state = "rejected";
    if (league) {
      proposal.rejectionReason = "admin_rejected"; proposal.rejectedFingerprints = [...new Set([...(proposal.rejectedFingerprints??[]),scorerFingerprint(proposal)])];
      proposal.reanalysisLimitReached=(proposal.reanalysisAttempts??0)>=2;
      if(!proposal.reanalysisLimitReached)proposal.reanalysisAttempts=(proposal.reanalysisAttempts??0)+1;
      proposal.lastReanalysisVersion=proposal.analysisVersion??null;
      await env.APPROVALS.put("league-decision:"+id,makeMarker(id,fixture,"rejected"));
    }
    proposal.lastActionAt = new Date().toISOString();
    await env.APPROVALS.put(key, JSON.stringify(proposal), { expirationTtl: MAX_PROPOSAL_AGE_SECONDS });
    if(league&&await env.APPROVALS.get(key)===JSON.stringify(proposal))await reanalyzeRejected(proposal,env);
    return;
  }

  if (league && !approvalAllowed(proposal)) {
    console.log(JSON.stringify({event:"league_scorer_approval_blocked",proposalId:id,reason:"unverified_scorer_evidence"}));
    return;
  }
  if(league&&!proposal.recordedResult){
    let recorded;
    try{recorded=await loadRecordedFixtures();}catch{blocked("recorded_fixture_check_unavailable");return;}
    if(await env.APPROVALS.get(key)!==raw||!await deliveryReady(env.APPROVALS,proposal)){blocked("kv_snapshot_changed");return;}
    if(isRecordedFixture(recorded,proposal.home,proposal.away,proposal.matchDate)){blocked("already_recorded_requires_correction");await sendReanalysisStatus(proposal,env,"이미 기록된 경기입니다. 기록 정정 알림에서 다시 확인해 주세요.").catch(()=>{});return;}
  }
  if(proposal.kind==="lineup" && (proposal.unresolvedSlots??[]).length){
    await sendLineupApproval(proposal,env,false);
    return;
  }
  if (selected === "confirm") {
    if ((!proposal.needsReview&&!proposal.recordedResult) || proposal.state !== "awaiting_confirmation") { blocked("confirmation_not_expected"); return; }
    if(proposal.recordedResult){
      let fresh;
      try{
        const [rows,recorded]=await Promise.all([latestLeagueRows(proposal),loadRecordedFixtures()]);
        fresh=recordedLeagueCorrection(buildLeagueProposal(rows,recorded.scorerHistory),uniqueRecordedFixture(recorded,proposal),recorded.scorerHistory);
      }catch{blocked("correction_revalidation_unavailable");await sendReanalysisStatus(proposal,env,"정정 자료를 다시 확인하지 못했습니다. 기존 승인 상태를 유지했으니 다시 승인해 주세요.").catch(()=>{});return;}
      if(!approvalAllowed(fresh)||!sameRecordedResult(proposal.recordedResult,fresh.recordedResult)||scorerFingerprint(proposal)!==scorerFingerprint(fresh)){blocked("correction_evidence_or_base_changed");await sendReanalysisStatus(proposal,env,"저장된 기록 또는 최종 API 결과가 바뀌었습니다. 이 승인 요청은 반영하지 않았습니다.").catch(()=>{});return;}
      proposal.confirmedCorrectionAt=new Date().toISOString();
    }
  } else if (selected === "approve") {
    if (proposal.needsReview||proposal.recordedResult) {
      if (proposal.state === "awaiting_confirmation") { blocked("awaiting_second_confirmation"); return; }
      if (proposal.state && proposal.state !== "held") return;

      const priorState = proposal.state;
      proposal.state = "awaiting_confirmation";
      proposal.confirmationRequestedAt = new Date().toISOString();
      await env.APPROVALS.put(key, JSON.stringify(proposal), { expirationTtl: MAX_PROPOSAL_AGE_SECONDS });
      try {
        await sendApprovalMessage(proposal, env, { confirmation: true });
      } catch (error) {
        if (priorState) proposal.state = priorState;
        else delete proposal.state;
        delete proposal.confirmationRequestedAt;
        await env.APPROVALS.put(key, JSON.stringify(proposal), { expirationTtl: MAX_PROPOSAL_AGE_SECONDS });
        throw error;
      }
      return;
    }
    if (proposal.state && proposal.state !== "held") return;
  } else {
    return;
  }

  if (proposal.kind === "lineup" && env.INSTAGRAM_LINEUP_ENABLED !== "true") return;
  if (proposal.kind === "forfeit" && env.FORFEIT_APPROVALS_ENABLED !== "true") return;
  const [owner, repository] = String(env.GITHUB_REPOSITORY || "").split("/");
  if (!owner || !repository || !env.GITHUB_TOKEN) throw new Error("GitHub dispatch settings are incomplete");

  if (league && (!await deliveryReady(env.APPROVALS,proposal)||await env.APPROVALS.get(key)!==raw||await terminalMarker(env.APPROVALS,proposal))) { blocked("dispatch_precondition_changed"); return; }
  const priorState = proposal.state;
  if(league){
    const reservation=makeMarker(id,fixture,"reserved");
    await env.APPROVALS.put("league-dispatch:"+id,reservation);
    if(await env.APPROVALS.get("league-dispatch:"+id)!==reservation||!await deliveryReady(env.APPROVALS,proposal)||await env.APPROVALS.get(key)!==raw){blocked("dispatch_reservation_changed");return;}
  }else{
    proposal.state = "dispatching";
    await env.APPROVALS.put(key, JSON.stringify(proposal), { expirationTtl: MAX_PROPOSAL_AGE_SECONDS });
  }
  const approvedProposal = { ...proposal, state: "approved", approvedAt: new Date().toISOString() };
  let response;
  try {
    response = await fetch("https://api.github.com/repos/" + encodeURIComponent(owner) + "/" + encodeURIComponent(repository) + "/dispatches", {
      method: "POST",
      headers: {
        authorization: "Bearer " + env.GITHUB_TOKEN,
        accept: "application/vnd.github+json",
        "content-type": "application/json",
        "x-github-api-version": "2022-11-28",
        "user-agent": "utd-scorer-approval"
      },
      body: JSON.stringify({
        event_type: proposal.kind === "lineup" ? "lineup-proposal-approved" : proposal.kind === "forfeit" ? "forfeit-proposal-approved" : proposal.competition === "faCup2627" ? "cup-scorer-proposal-approved" : "scorer-proposal-approved",
        client_payload: { proposal: approvedProposal }
      })
    });
  } catch (error) {
    if(!league){proposal.state = priorState;await env.APPROVALS.put(key, JSON.stringify(proposal), { expirationTtl: MAX_PROPOSAL_AGE_SECONDS });}
    throw error;
  }
  if (!response.ok) {
    if(!league){proposal.state = priorState;await env.APPROVALS.put(key, JSON.stringify(proposal), { expirationTtl: MAX_PROPOSAL_AGE_SECONDS });}
    throw new Error("GitHub dispatch failed: " + response.status + " " + (await response.text()).slice(0, 500));
  }
  if(league)await env.APPROVALS.put("league-dispatch-result:"+id,makeMarker(id,fixture,"accepted"));
  proposal.state = "approved";
  proposal.lastActionAt = new Date().toISOString();
  await env.APPROVALS.put(key, JSON.stringify(proposal), { expirationTtl: MAX_PROPOSAL_AGE_SECONDS });
  } finally { if (lockKey) leagueLocks.delete(lockKey); }
}

async function signedPayload(id, action, env) {
  return action + ":" + id + ":" + await sign(id + ":" + action, env.APPROVAL_SIGNING_SECRET || "");
}

async function sign(value, secret) {
  if (!secret || secret.length < 32) throw new Error("Signing secret must be at least 32 characters");
  const key = await crypto.subtle.importKey(
    "raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]
  );
  const signature = new Uint8Array(await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(value)));
  return Array.from(signature, b => b.toString(16).padStart(2, "0")).join("");
}

async function verifyMetaSignature(raw, supplied, secret) {
  if (!secret || !supplied) return false;
  const expected = "sha256=" + await sign(raw, secret);
  return constantTimeEqual(supplied, expected);
}

function constantTimeEqual(a, b) {
  if (a.length !== b.length) return false;
  let result = 0;
  for (let i = 0; i < a.length; i++) result |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return result === 0;
}

// Cup snapshots are generated by the cup data sync, not evaluated as JavaScript.
async function scanCupApprovals(env) {
 if(env.CUP_APPROVALS_ENABLED !== "true") return;
 try {
  const [api,snapshot]=await Promise.all([fetch(API_URL),fetch("https://raw.githubusercontent.com/Chizumulu/UTD/main/automation/cup-sync/cup-snapshot.json",{cache:"no-store"})]);
  if(!api.ok||!snapshot.ok) throw Error("Cup source unavailable");
  const data=await api.json(),cup=await snapshot.json();
  if(cup.id!=="faCup2627"||!Array.isArray(cup.rounds)) throw Error("Invalid cup snapshot");
  const {proposals,held}=planCupScorers(data.items,cup);
   if(env.FORFEIT_APPROVALS_ENABLED === "true"){
    for(const p of planCupForfeits(data.items,cup)){
     const key="match:"+p.matchKey;
     if(await env.APPROVALS.get(key))continue;
     const id=crypto.randomUUID();
     const proposal={...p,id,createdAt:new Date().toISOString()};
     await env.APPROVALS.put("proposal:"+id,JSON.stringify(proposal),{expirationTtl:MAX_PROPOSAL_AGE_SECONDS});
     await env.APPROVALS.put(key,id,{expirationTtl:MAX_PROPOSAL_AGE_SECONDS});
     try{await sendApprovalMessage(proposal,env);}catch(error){await env.APPROVALS.delete("proposal:"+id);await env.APPROVALS.delete(key);throw error;}
    }
   }
  let sent=0;
  for(const p of proposals){
   const fixture=cup.rounds.flatMap(r=>r.matches??[]).find((f)=>f.id===p.fixtureId)??cup.rounds[Number(p.fixtureId.match(/^round:(\d+):match:(\d+)$/)?.[1])]?.matches?.[Number(p.fixtureId.match(/^round:(\d+):match:(\d+)$/)?.[2])];
   if(!fixture||fixture.chizumuluScorers?.length)continue;
   const key="match:"+p.approvalKey;
   if(await env.APPROVALS.get(key))continue;
   const id=crypto.randomUUID();
   const proposal={...p,id,matchKey:p.approvalKey,matchDate:p.date,createdAt:new Date().toISOString(),needsReview:false,reviewWarnings:[]};
   await env.APPROVALS.put("proposal:"+id,JSON.stringify(proposal),{expirationTtl:MAX_PROPOSAL_AGE_SECONDS});
   await env.APPROVALS.put(key,id,{expirationTtl:MAX_PROPOSAL_AGE_SECONDS});
   try{await sendApprovalMessage(proposal,env);sent++;}catch(error){await env.APPROVALS.delete("proposal:"+id);await env.APPROVALS.delete(key);throw error;}
  }
  console.log(JSON.stringify({event:"cup_scorer_scan_summary",sent,held:held.length}));
 }catch(error){console.error(JSON.stringify({event:"cup_scorer_scan_failed",error:String(error)}));return {ok:false};}
}

async function receiveLineupProposal(request, env) {
  if (env.INSTAGRAM_LINEUP_ENABLED !== "true") return Response.json({ok:false}, {status:503});
  const expected=String(env.LINEUP_INGEST_TOKEN||"");
  const supplied=request.headers.get("authorization")?.match(/^Bearer\s+(.+)$/i)?.[1]||"";
  if(expected.length<32||!constantTimeEqual(supplied,expected))return Response.json({ok:false},{status:401});
  const raw=await request.text();
  if(raw.length>16000)return Response.json({ok:false},{status:413});
  let p;try{p=JSON.parse(raw);}catch{return Response.json({ok:false},{status:400});}
  const validPlayer=x=>x&&Number.isInteger(x.number)&&x.number>0&&x.number<100&&typeof x.nameKo==="string"&&x.nameKo.trim().length>0&&x.nameKo.length<=80;
  if(p?.kind!=="lineup"||!/^\d{5,30}$/.test(String(p.postId))||!["league","faCup2627"].includes(p.competition)||!/^\d{4}-\d{2}-\d{2}$/.test(p.matchDate||"")||
    ![p.home,p.away].every(x=>typeof x==="string"&&x.length>0&&x.length<=120)||
    !Array.isArray(p.starters)||p.starters.length!==11||!Array.isArray(p.bench)||!p.bench.length||p.bench.length>12||
    ![...p.starters,...p.bench].every(x=>x?.unresolved===true||validPlayer(x))||new Set([...p.starters,...p.bench].filter(x=>!x.unresolved).map(x=>x.number)).size!==[...p.starters,...p.bench].filter(x=>!x.unresolved).length)
    return Response.json({ok:false,error:"Invalid lineup proposal"},{status:400});
  if(!validatePartialLineup(p)||!validateReviewMatches(p))return Response.json({ok:false,error:"Invalid lineup review metadata"},{status:400});
  const matchKey="lineup:"+p.postId;
  const key="match:"+matchKey;
  if(await env.APPROVALS.get(key))return Response.json({ok:true,duplicate:true});
  const id=crypto.randomUUID();
  const proposal={...p,id,matchKey,state:"pending",needsReview:true,reviewWarnings:["공식 라인업 이미지와 선수 및 포지션을 대조하세요"],createdAt:new Date().toISOString()};
  delete proposal.state;
  await env.APPROVALS.put("proposal:"+id,JSON.stringify(proposal),{expirationTtl:MAX_PROPOSAL_AGE_SECONDS});
  await env.APPROVALS.put(key,id,{expirationTtl:MAX_PROPOSAL_AGE_SECONDS});
  try{
    await sendLineupApproval(proposal,env,false);
    console.log(JSON.stringify({event:"instagram_lineup_approval_sent",postId:p.postId,proposalId:id}));
    return Response.json({ok:true,id});
  }catch(error){
    await env.APPROVALS.delete(key);await env.APPROVALS.delete("proposal:"+id);
    console.error(JSON.stringify({event:"instagram_lineup_approval_failed",error:String(error)}));
    return Response.json({ok:false,error:"Lineup notification failed"},{status:502});
  }
}

async function sendLineupApproval(p,env,confirmation){
  if(!env.WHATSAPP_LINEUP_TEMPLATE_NAME)throw Error("Lineup template not configured");
  const actions=confirmation?["confirm","hold","reject"]:["approve","hold","reject"];
  const buttons=await Promise.all(actions.map(async(action,i)=>({type:"button",sub_type:"quick_reply",index:String(i),parameters:[{type:"payload",payload:await signedPayload(p.id,action,env)}]})));
  const values=lineupMessageValues(p,confirmation);
  const response=await fetch(String(env.WHATSAPP_GRAPH_URL||"").replace(/\/$/,"")+"/"+encodeURIComponent(env.WHATSAPP_PHONE_NUMBER_ID)+"/messages",{
   method:"POST",headers:{authorization:"Bearer "+env.WHATSAPP_ACCESS_TOKEN,"content-type":"application/json"},
   body:JSON.stringify({messaging_product:"whatsapp",to:env.WHATSAPP_ADMIN_WA_ID,type:"template",template:{name:env.WHATSAPP_LINEUP_TEMPLATE_NAME,language:{code:env.WHATSAPP_TEMPLATE_LANGUAGE||"ko"},components:[{type:"body",parameters:values.map(v=>({type:"text",text:sanitizeTemplateText(v)}))},...buttons]}})
  });
  if(!response.ok)throw Error("Lineup WhatsApp HTTP "+response.status);
}

async function handleLineupCorrection(text,env){
 if(env.INSTAGRAM_LINEUP_ENABLED!=="true")return;
 const m=text.trim().match(/^수정\s+([0-9a-f-]{36})\s+(\d{1,2})\s+(\d{1,2})$/i);
 if(!m)return;
 const key="proposal:"+m[1];
 const raw=await env.APPROVALS.get(key);
 if(!raw)return;
 const p=JSON.parse(raw);
 if(p.kind!=="lineup"||p.state&&!["pending","held"].includes(p.state))return;
 let next;
 try{next=correctLineupSlot(p,Number(m[2])-1,Number(m[3]));}
 catch(error){console.warn(JSON.stringify({event:"lineup_correction_rejected",proposalId:p.id,error:String(error)}));return;}
 await env.APPROVALS.put(key,JSON.stringify(next),{expirationTtl:MAX_PROPOSAL_AGE_SECONDS});
 await sendLineupApproval(next,env,false);
 console.log(JSON.stringify({event:"lineup_slot_corrected",proposalId:p.id,slot:Number(m[2]),remaining:next.unresolvedSlots.length}));
}

 // Read-only diagnostics. Synthetic approvals use isolated memory and never the production KV or network.
async function runLineupDiagnostics(request, env) {
 const expected=String(env.LINEUP_INGEST_TOKEN||"");
 const supplied=request.headers.get("authorization")?.match(/^Bearer\s+(.+)$/i)?.[1]||"";
 if(expected.length<32||!constantTimeEqual(supplied,expected))return Response.json({ok:false},{status:401});
 const checks={ingestAuthentication:true,automaticDiscoveryEnabled:env.INSTAGRAM_LINEUP_ENABLED==="true",signingSecretConfigured:String(env.APPROVAL_SIGNING_SECRET||"").length>=32,templateConfigured:!!env.WHATSAPP_LINEUP_TEMPLATE_NAME};
 try {
  const players=Array.from({length:13},(_,i)=>({number:i+1,nameKo:"테스트 선수 "+(i+1)}));
  const p={kind:"lineup",id:crypto.randomUUID(),matchDate:"2099-01-01",home:"테스트 홈",away:"테스트 원정",starters:players.slice(0,11),bench:[players[11],{number:null,nameKo:"미확인",unresolved:true}],unresolvedSlots:[{slot:12}],correctionRoster:players,needsReview:true};
  checks.partialValid=validatePartialLineup(p)&&validateReviewMatches(p);
  let duplicateRejected=false;try{correctLineupSlot(p,12,1);}catch{duplicateRejected=true;}
  checks.duplicateCorrectionRejected=duplicateRejected;
  const corrected=correctLineupSlot(p,12,13);
  checks.correctionValid=validatePartialLineup(corrected)&&corrected.unresolvedSlots.length===0;
  checks.templateVariables=lineupMessageValues(corrected,false).length===4&&lineupMessageValues(corrected,true)[0].startsWith("2차 확인");
  const memory=new Map();
  const mock={...env,INSTAGRAM_LINEUP_ENABLED:"false",APPROVALS:{get:async k=>memory.get(k)??null,put:async(k,v)=>{memory.set(k,v);}}};
  // Only call real handler for hold/reject and premature confirmation; these branches cannot send or dispatch.
  const key="proposal:"+p.id;
  await mock.APPROVALS.put(key,JSON.stringify(corrected));
  await handleAction(await signedPayload(p.id,"confirm",mock),mock);
  checks.prematureConfirmationBlocked=JSON.parse(memory.get(key)).state==="held";
  await handleAction(await signedPayload(p.id,"hold",mock),mock);
  checks.holdValid=JSON.parse(memory.get(key)).state==="held";
  await handleAction(await signedPayload(p.id,"reject",mock),mock);
  checks.rejectValid=JSON.parse(memory.get(key)).state==="rejected";
  // A correctly signed second confirmation with discovery disabled must not dispatch.
  await mock.APPROVALS.put(key,JSON.stringify({...corrected,state:"awaiting_confirmation"}));
  await handleAction(await signedPayload(p.id,"confirm",mock),mock);
  checks.disabledDispatchBlocked=JSON.parse(memory.get(key)).state==="awaiting_confirmation";
 }catch{checks.localChecksFailed=true;}
 try{const posts=await fetchLineupFeed(env.UTD_INSTAGRAM_TOKEN,{cutoff:Date.now()});checks.instagramRead=true;checks.instagramPostCount=posts.length;}catch{checks.instagramRead=false;}
 const ok=checks.signingSecretConfigured&&checks.templateConfigured&&checks.partialValid&&checks.duplicateCorrectionRejected&&checks.correctionValid&&checks.templateVariables&&checks.prematureConfirmationBlocked&&checks.holdValid&&checks.rejectValid&&checks.disabledDispatchBlocked&&checks.instagramRead&&!checks.localChecksFailed;
 return Response.json({ok:Boolean(ok),checks,mode:"read-only; no production KV writes, WhatsApp sends or GitHub dispatches"},{status:ok?200:503});
}

// Named exports are used by isolated Node regression tests; Worker default handler unchanged.
export { scanForCompletedMatches, handleAction, signedPayload, publishLeagueRevision, publishFocusedProposal };

// Draft integration export only; no route, cron task, environment activation or external call.
export { productionCorrectionBridge } from './draft-worker-bridge.mjs';
