(function () {
  "use strict";

  var API_BASE = (window.UTD_PUSH_API_URL || "").trim().replace(/\/+$/, "");
  var SERVICE_WORKER_URL = "/UTD/OneSignalSDKWorker.js";
  var SERVICE_WORKER_SCOPE = "/UTD/";
  var cachedConfig = null;
  var buttonStatusRequest = 0;
  var NOTIFICATION_PREFERENCES_KEY = "utd-match-alert-types";
  var NOTIFICATION_TYPES = ["schedule", "reminder", "live", "result"];
  var activeNotificationTypes = null;
  var preferencesRequest = 0;
  var preferenceSubscription = null;
  var deviceTestInFlight = false;
  var rejectedSubscription = null;
  var replacingSubscription = false;

  function isKoreanUi() {
    if (typeof isKorean === "boolean") return isKorean;
    return typeof window.isKorean === "undefined" ? true : !!window.isKorean;
  }

  function setLabel(label, ko, en) {
    if (!label) return;
    label.setAttribute("data-ko", ko);
    label.setAttribute("data-en", en);
    label.textContent = isKoreanUi() ? ko : en;
  }

  function notice(titleKo, titleEn, bodyKo, bodyEn, detail) {
    var title = isKoreanUi() ? titleKo : titleEn;
    var body = isKoreanUi() ? bodyKo : bodyEn;
    if (typeof window.showNoticeSheet === "function") {
      window.showNoticeSheet({ title: title, desc: body, detail: detail || "" });
    } else {
      window.alert([title, body, detail].filter(Boolean).join("\n\n"));
    }
  }

  function toast(ko, en) {
    var message = isKoreanUi() ? ko : en;
    if (typeof window.showToast === "function") window.showToast(message);
    else window.alert(message);
  }

  async function api(path, options) {
    if (!API_BASE) throw new Error("Push API URL is not configured.");
    var response = await fetch(API_BASE + path, Object.assign({
      headers: { "Content-Type": "application/json" },
      mode: "cors",
      cache: "no-store"
    }, options || {}));
    var value = null;
    try { value = await response.json(); } catch (_error) {}
    if (!response.ok) throw new Error((value && value.error) || ("HTTP " + response.status));
    return value;
  }

  async function getConfig() {
    if (!cachedConfig) {
      var config = await api("/api/push/config", { method: "GET" });
      if (!config || !config.publicKey) throw new Error("Push server did not return a VAPID public key.");
      cachedConfig = config;
    }
    return cachedConfig;
  }

  function base64UrlToBytes(value) {
    var padding = "=".repeat((4 - value.length % 4) % 4);
    var base64 = (value + padding).replace(/-/g, "+").replace(/_/g, "/");
    var raw = atob(base64);
    var result = new Uint8Array(raw.length);
    for (var i = 0; i < raw.length; i += 1) result[i] = raw.charCodeAt(i);
    return result;
  }

  function arrayBufferToBase64Url(value) {
    var bytes = value instanceof ArrayBuffer ? new Uint8Array(value) : new Uint8Array(value.buffer, value.byteOffset, value.byteLength);
    var binary = "";
    for (var i = 0; i < bytes.length; i += 1) binary += String.fromCharCode(bytes[i]);
    return btoa(binary).replace(/=/g, "").replace(/\+/g, "-").replace(/\//g, "_");
  }

  function subscriptionUsesKey(subscription, publicKey) {
    try {
      var currentKey = subscription.options && subscription.options.applicationServerKey;
      return !!currentKey && arrayBufferToBase64Url(currentKey) === publicKey;
    } catch (_error) {
      return false;
    }
  }

  async function getRegistration(registerIfMissing) {
    if (!("serviceWorker" in navigator) || !("PushManager" in window)) {
      throw new Error("This browser does not support Web Push.");
    }
    var registration = await navigator.serviceWorker.getRegistration(SERVICE_WORKER_SCOPE);
    if (!registration && registerIfMissing) {
      registration = await navigator.serviceWorker.register(SERVICE_WORKER_URL, { scope: SERVICE_WORKER_SCOPE });
      await navigator.serviceWorker.ready;
      registration = await navigator.serviceWorker.getRegistration(SERVICE_WORKER_SCOPE) || registration;
    }
    return registration;
  }

  async function getMatchingSubscription(config) {
    var registration = await getRegistration(false);
    if (!registration || !registration.pushManager) return null;
    var subscription = await registration.pushManager.getSubscription();
    if (!subscription) return null;
    if (!subscriptionUsesKey(subscription, config.publicKey)) return null;
    return subscription;
  }

  function validNotificationTypes(types) {
    return Array.isArray(types) && types.length <= NOTIFICATION_TYPES.length &&
      new Set(types).size === types.length &&
      types.every(function (type) { return NOTIFICATION_TYPES.indexOf(type) !== -1; });
  }

  function rememberNotificationTypes(types) {
    try { localStorage.setItem(NOTIFICATION_PREFERENCES_KEY, JSON.stringify(types)); } catch (_error) {}
  }

  function savedNotificationTypes() {
    try {
      var value = JSON.parse(localStorage.getItem(NOTIFICATION_PREFERENCES_KEY));
      if (validNotificationTypes(value)) return value;
    } catch (_error) {}
    return undefined;
  }

  function sendSubscription(path, subscription, notificationTypes) {
    return api("/api/push/" + path, {
      method: "POST",
      body: JSON.stringify({ subscription: subscription.toJSON(), notificationTypes: notificationTypes })
    });
  }

  async function readMatchAlertStatus() {
    if (Notification.permission === "denied") return { registered: false };
    var config = await getConfig();
    var subscription = await getMatchingSubscription(config);
    if (!subscription) return { registered: false };
    var status;
    try {
      status = await sendSubscription("subscriptions/status", subscription);
    } catch (error) {
      if (error.message === "invalid_push_endpoint") error.rejectedSubscription = subscription;
      throw error;
    }
    if (!status || typeof status.registered !== "boolean") {
      throw new Error("Push server did not return the subscription status.");
    }
    return status;
  }

  async function hasRegisteredMatchAlerts() {
    return (await readMatchAlertStatus()).registered;
  }

  async function registerSubscription(subscription) {
    var remembered = savedNotificationTypes();
    var result = await sendSubscription("subscriptions", subscription, remembered);
    if (!result || result.ok !== true) {
      throw new Error("Push server did not confirm registration.");
    }
    buttonStatusRequest += 1;
    activeNotificationTypes = remembered || null;
    renderButton(true, null);
    void refreshButton();
  }

  function supportsMatchAlerts() {
    return !!API_BASE && "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;
  }

  function renderButton(on, error) {
    var button = document.getElementById("pushAlertBtn");
    var label = document.getElementById("pushAlertLbl");
    if (!button || !label) return;
    if (!supportsMatchAlerts()) {
      setLabel(label, "경기 알림 사용 불가", "Match alerts unavailable");
      button.disabled = true;
      button.style.display = "none";
      return;
    }
    if (error) {
      if (error === "invalid_push_endpoint") setLabel(label, "알림 연결 복구", "Repair alerts");
      else setLabel(label, "알림 연결 재시도", "Retry alerts");
      button.disabled = Notification.permission === "denied";
      // Preserve short service notices in the UI language. Keep endpoints, codes and technical diagnostics out of the tooltip.
      var readable = isKoreanUi()
        ? /^[가-힣0-9 ,.?!]{3,90}$/.test(error)
        : /^[A-Za-z][A-Za-z ,.'!?-]{2,89}$/.test(error) && /\b(?:unavailable|try again|temporarily|maintenance|offline|denied|blocked)\b/i.test(error);
      button.title = readable ? error : (isKoreanUi() ? "알림 연결을 확인해 주세요." : "Check your notification connection.");
    } else {
      var blocked = Notification.permission === "denied";
      var paused = on && activeNotificationTypes && activeNotificationTypes.length === 0;
      setLabel(
        label,
        blocked ? "알림 차단됨 (브라우저 설정)" : (paused ? "경기 알림 일시 정지" : (on ? "경기 알림 켜짐" : "경기 알림 받기")),
        blocked ? "Blocked in browser settings" : (paused ? "Match alerts paused" : (on ? "Match alerts on" : "Match alerts"))
      );
      button.disabled = blocked;
      button.title = "";
    }
    button.setAttribute("aria-pressed", on ? "true" : "false");
    button.classList.toggle("is-on", !!on);
    button.style.display = "";
  }

  async function refreshButton() {
    if (!supportsMatchAlerts()) {
      renderButton(false, null);
      return;
    }
    var request = ++buttonStatusRequest;
    try {
      var status = await readMatchAlertStatus();
      if (request === buttonStatusRequest) {
        activeNotificationTypes = validNotificationTypes(status.notificationTypes) ? status.notificationTypes : null;
        if (activeNotificationTypes) rememberNotificationTypes(activeNotificationTypes);
        renderButton(status.registered, null);
      }
    } catch (error) {
      if (request === buttonStatusRequest) {
        renderButton(false, error && error.message ? error.message : String(error));
      }
    }
  }

  async function toggleMatchAlerts() {
    if (replacingSubscription) return;
    if (!API_BASE) {
      notice("경기 알림을 켤 수 없어요", "Match alerts unavailable", "알림 서비스가 아직 준비되지 않았어요. 잠시 후 다시 시도해 주세요.", "The alert service is not ready. Please try again later.");
      return;
    }
    try {
      var registered = await hasRegisteredMatchAlerts();
      renderButton(registered, null);
      var dialog = document.getElementById(registered ? "disableMatchAlertsDialog" : "enableMatchAlertsDialog");
      if (dialog && typeof dialog.showModal === "function") {
        if (registered && !deviceTestInFlight) setDeviceTestStatus("", "");
        dialog.showModal();
      } else if (window.confirm(registered ? "경기 알림을 끄시겠어요?" : "득점과 경기 상태 알림을 받으시겠어요?")) {
        if (registered) await confirmDisableMatchAlerts();
        else await enableMatchAlerts();
      }
    } catch (error) {
      renderButton(false, error.message);
      if (error.rejectedSubscription) {
        var repair = document.getElementById("repairMatchAlertsDialog");
        if (repair && typeof repair.showModal === "function") {
          rejectedSubscription = error.rejectedSubscription;
          repair.onclose = function () { rejectedSubscription = null; };
          repair.showModal();
          return;
        }
      }
      notice("알림 상태를 확인하지 못했어요", "Could not check alert status", "잠시 후 다시 시도해 주세요.", "Please try again in a moment.");
    }
  }

  // Only a confirmed repair may replace the exact subscription rejected by the server.
  async function replaceRejectedMatchAlerts() {
    var dialog = document.getElementById("repairMatchAlertsDialog");
    if (!dialog || !dialog.open || !rejectedSubscription || replacingSubscription) return;
    var rejected = rejectedSubscription;
    rejectedSubscription = null;
    replacingSubscription = true;
    dialog.close();
    try {
      var subscription = await getMatchingSubscription(await getConfig());
      if (!subscription || subscription.endpoint !== rejected.endpoint || Notification.permission !== "granted") {
        await refreshButton();
        return;
      }
      if (!await subscription.unsubscribe()) throw new Error("subscription_not_removed");
      await enableMatchAlerts();
    } catch (error) {
      await refreshButton();
      notice("알림 연결을 복구하지 못했어요", "Could not repair push", "브라우저의 알림 설정을 확인해 주세요.", "Check the notification settings in your browser.");
    } finally {
      replacingSubscription = false;
    }
  }

  function closeEnableMatchAlertsDialog() {
    var dialog = document.getElementById("enableMatchAlertsDialog");
    if (dialog && dialog.open) dialog.close();
  }

  function closeDisableMatchAlertsDialog() {
    var dialog = document.getElementById("disableMatchAlertsDialog");
    if (dialog && dialog.open) dialog.close();
  }

  function setDeviceTestStatus(ko, en) {
    setLabel(document.getElementById("matchAlertDeviceTestStatus"), ko, en);
  }

  async function sendTestMatchAlert() {
    var dialog = document.getElementById("disableMatchAlertsDialog");
    if (!dialog.open || deviceTestInFlight) return;
    if (!("Notification" in window) || Notification.permission !== "granted") {
      setDeviceTestStatus("먼저 브라우저 설정에서 이 사이트의 알림을 허용해 주세요.",
        "Allow notifications for this site in your browser settings first.");
      return;
    }
    var button = document.getElementById("matchAlertDeviceTestBtn");
    deviceTestInFlight = true;
    button.disabled = true;
    setDeviceTestStatus("이 기기로 테스트 알림을 보내는 중…", "Sending a test alert to this device…");
    try {
      var config = await getConfig();
      var subscription = await getMatchingSubscription(config);
      if (!subscription) throw new Error("subscription_not_registered");
      var response = await sendSubscription("subscriptions/test", subscription);
      if (!response || response.accepted !== true) throw new Error("device_test_delivery_failed");
      setDeviceTestStatus("푸시 서비스가 발송 요청을 받았어요. 이 기기에 알림이 뜨는지 확인해 주세요.",
        "The push service accepted the test. Check whether an alert appears on this device.");
    } catch (error) {
      if (error.message === "subscription_not_registered" || error.message === "subscription_expired") {
        setDeviceTestStatus("이 기기의 알림 연결을 확인할 수 없어요. 연결 복구 후 다시 시도해 주세요.",
          "This device's alert registration could not be verified. Repair the connection and try again.");
      } else if (error.message === "device_test_rate_limited") {
        setDeviceTestStatus("테스트 알림은 30초에 한 번 보낼 수 있어요.", "You can send one test alert every 30 seconds.");
      } else {
        setDeviceTestStatus("테스트 알림을 보내지 못했어요. 잠시 후 다시 시도해 주세요.",
          "Could not send the test alert. Please try again shortly.");
      }
    } finally {
      deviceTestInFlight = false;
      button.disabled = false;
    }
  }

  function setPreferencesFormBusy(dialog, busy, messageKo, messageEn) {
    dialog.querySelector("fieldset").disabled = busy;
    document.getElementById("matchAlertPreferencesSave").disabled = busy;
    setLabel(document.getElementById("matchAlertPreferencesMessage"), messageKo, messageEn);
  }

  async function openMatchAlertPreferences() {
    closeDisableMatchAlertsDialog();
    var dialog = document.getElementById("matchAlertPreferencesDialog");
    if (dialog.dataset.saving) return;
    var read = ++preferencesRequest;
    preferenceSubscription = null;
    document.getElementById("matchAlertPreferencesRetry").hidden = true;
    dialog.querySelectorAll("input").forEach(function (input) { input.checked = false; });
    setPreferencesFormBusy(dialog, true, "알림 설정을 불러오는 중…", "Loading alert settings…");
    if (!dialog.open) dialog.showModal();
    try {
      var config = await getConfig();
      var subscription = await getMatchingSubscription(config);
      if (!subscription) throw new Error("This device has no matching push subscription.");
      var response = await sendSubscription("subscriptions/preferences", subscription);
      if (read !== preferencesRequest || !dialog.open) return;
      var types = response && response.notificationTypes;
      if (!validNotificationTypes(types)) throw new Error("Push server did not return valid notification types.");
      preferenceSubscription = subscription;
      activeNotificationTypes = types;
      rememberNotificationTypes(types);
      buttonStatusRequest += 1;
      renderButton(true, null);
      dialog.querySelectorAll("input").forEach(function (input) {
        input.checked = types.indexOf(input.value) !== -1;
      });
      setPreferencesFormBusy(dialog, false, "", "");
    } catch (error) {
      if (read !== preferencesRequest || !dialog.open) return;
      setPreferencesFormBusy(dialog, true, "알림 설정을 불러오지 못했어요.", "Could not load alert settings.");
      document.getElementById("matchAlertPreferencesRetry").hidden = false;
    }
  }

  async function saveMatchAlertPreferences() {
    var dialog = document.getElementById("matchAlertPreferencesDialog");
    if (!dialog.open || !preferenceSubscription || dialog.dataset.saving) return;
    var types = Array.from(dialog.querySelectorAll("input:checked"), function (input) { return input.value; });
    dialog.dataset.saving = "1";
    setPreferencesFormBusy(dialog, true, "저장 중…", "Saving…");
    try {
      var response = await sendSubscription("subscriptions/preferences", preferenceSubscription, types);
      var saved = response && response.notificationTypes;
      if (!validNotificationTypes(saved) || saved.length !== types.length ||
          !types.every(function (type) { return saved.indexOf(type) !== -1; })) {
        throw new Error("Push server did not confirm alert settings.");
      }
      activeNotificationTypes = saved;
      rememberNotificationTypes(saved);
      buttonStatusRequest += 1;
      renderButton(true, null);
      dialog.close();
      toast("이 기기의 알림 설정을 저장했어요.", "Alert settings saved for this device.");
    } catch (error) {
      setPreferencesFormBusy(dialog, false, "저장하지 못했어요. 다시 시도해 주세요.", "Could not save the settings. Please try again.");
    } finally {
      delete dialog.dataset.saving;
    }
  }

  async function enableMatchAlerts() {
    closeEnableMatchAlertsDialog();
    if (Notification.permission === "denied") {
      notice("브라우저에서 알림이 차단돼 있어요", "Notifications are blocked", "브라우저 설정에서 이 사이트의 알림을 허용해 주세요.", "Allow notifications for this site in your browser settings.");
      return;
    }

    try {
      var permission = Notification.permission;
      if (permission !== "granted") permission = await Notification.requestPermission();
      if (permission !== "granted") {
        await refreshButton();
        return;
      }

      var config = await getConfig();
      var registration = await getRegistration(true);
      var subscription = await registration.pushManager.getSubscription();
      if (subscription && !subscriptionUsesKey(subscription, config.publicKey)) {
        await subscription.unsubscribe();
        subscription = null;
      }
      if (!subscription) {
        subscription = await registration.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: base64UrlToBytes(config.publicKey)
        });
      }

      await registerSubscription(subscription);
      try { window.UTDAnalytics?.action("utd_notification_subscribe","web_push"); } catch (_) {}
      toast("이 기기에서 경기 알림을 받습니다.", "Match alerts are enabled on this device.");
    } catch (error) {
      console.error("Web Push subscription failed:", error);
      await refreshButton();
      if (error.message === "invalid_push_endpoint") {
        notice("이 브라우저의 알림 주소를 지원하지 않아요", "Unsupported push address", "Chrome, Edge, Firefox 또는 Safari에서 사이트를 직접 열고 알림을 설정해 주세요.", "Open this site directly in Chrome, Edge, Firefox or Safari to set up alerts.");
        return;
      }
      notice("알림을 켜지 못했어요", "Could not enable alerts", "잠시 후 다시 시도해 주세요.", "Please try again in a moment.");
    }
  }

  async function confirmDisableMatchAlerts() {
    closeDisableMatchAlertsDialog();
    try {
      var config = await getConfig();
      var subscription = await getMatchingSubscription(config);
      if (subscription) {
        try {
          await api("/api/push/subscriptions", {
            method: "DELETE",
            body: JSON.stringify({ endpoint: subscription.endpoint })
          });
        } finally {
          await subscription.unsubscribe();
        }
      }
      await refreshButton();
      if (subscription) { try { window.UTDAnalytics?.action("utd_notification_unsubscribe","web_push"); } catch (_) {} }
      toast("이 기기의 경기 알림을 껐어요.", "Match alerts are off on this device.");
    } catch (error) {
      await refreshButton();
      notice("알림을 끄지 못했어요", "Could not turn off alerts", "잠시 후 다시 시도해 주세요.", "Please try again in a moment.");
    }
  }

  async function repairMatchAlerts() {
    closeDisableMatchAlertsDialog();
    try {
      var config = await getConfig();
      var registration = await getRegistration(true);
      var subscription = await registration.pushManager.getSubscription();
      if (subscription && !subscriptionUsesKey(subscription, config.publicKey)) {
        await subscription.unsubscribe();
        subscription = null;
      }
      if (!subscription) {
        await enableMatchAlerts();
        return;
      }
      await registerSubscription(subscription);
      toast("이 기기의 알림 연결을 새로 고쳤어요.", "This device's push registration was refreshed.");
    } catch (error) {
      await refreshButton();
      notice("알림 연결을 복구하지 못했어요", "Could not repair push", "잠시 후 다시 시도해 주세요.", "Please try again in a moment.");
    }
  }

  window.toggleMatchAlerts = toggleMatchAlerts;
  window.hasRegisteredMatchAlerts = hasRegisteredMatchAlerts;
  window.enableMatchAlerts = enableMatchAlerts;
  window.confirmDisableMatchAlerts = confirmDisableMatchAlerts;
  window.repairMatchAlerts = repairMatchAlerts;
  window.replaceRejectedMatchAlerts = replaceRejectedMatchAlerts;
  window.closeEnableMatchAlertsDialog = closeEnableMatchAlertsDialog;
  window.closeDisableMatchAlertsDialog = closeDisableMatchAlertsDialog;
  window.sendTestMatchAlert = sendTestMatchAlert;
  window.openMatchAlertPreferences = openMatchAlertPreferences;
  window.saveMatchAlertPreferences = saveMatchAlertPreferences;
  window.matchAlertNotice = notice;
  window.matchAlertToast = toast;
  window.subscribeMatchAlerts = toggleMatchAlerts;

  document.addEventListener("DOMContentLoaded", refreshButton);
})();
