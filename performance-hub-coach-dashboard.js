import { createClient } from "https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm";

import { validateMediaFile, uploadSessionMedia } from "/performance-hub-session-media.js?v=20261107-auto";

const SUPABASE_URL = "https://hunrekcnmtabowiivmrk.supabase.co";
const SUPABASE_PUBLISHABLE_KEY = "sb_publishable_yfi5vW_HTltDcUPAqmqiyQ_qSnckDNJ";

const supabase = createClient(
  SUPABASE_URL,
  SUPABASE_PUBLISHABLE_KEY,
  { auth: { persistSession: true, autoRefreshToken: true } }
);

const $ = (id) => document.getElementById(id);

let currentUser = null;
let currentSession = null;
let mediaJobs = [];
let savingSession = false;
let todaySessions = [];
let calendarSessionIds=null, dayLoadVersion=0;
let selectedDay=new URLSearchParams(location.search).get("day")||localDateISO();

function toast(message, error = false) {
  const el = $("toast");
  el.textContent = message;
  el.style.borderColor = error
    ? "rgba(255,146,146,.4)"
    : "rgba(219,193,129,.25)";
  el.classList.remove("hidden");
  setTimeout(() => el.classList.add("hidden"), 3200);
}

function escapeHtml(value = "") {
  return String(value).replace(
    /[&<>"']/g,
    (c) => ({
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      '"': "&quot;",
      "'": "&#39;"
    })[c]
  );
}

function fmtTime(iso) {
  return new Intl.DateTimeFormat("en-GB", {
    timeZone: "Europe/London",
    hour: "2-digit",
    minute: "2-digit"
  }).format(new Date(iso));
}

function fmtDateLong(date = new Date()) {
  return new Intl.DateTimeFormat("en-GB", {
    timeZone: "Europe/London",
    weekday: "long",
    day: "numeric",
    month: "long"
  }).format(date);
}

function localDateISO(date = new Date()) {
  return new Intl.DateTimeFormat('en-CA',{timeZone:'Europe/London',year:'numeric',month:'2-digit',day:'2-digit'}).format(date);
}

function setDefaultStart() {
  const now = new Date();
  now.setMinutes(Math.ceil(now.getMinutes() / 15) * 15, 0, 0);
  const offset = now.getTimezoneOffset();
  const local = new Date(now.getTime() - offset * 60000)
    .toISOString()
    .slice(0, 16);
  $("newStart").value = local;
}

async function load() {
  const {
    data: { user }
  } = await supabase.auth.getUser();

  if (!user) {
    location.href = "/performance-hub-login.html";
    return;
  }

  currentUser = user;

  const {
    data: staff,
    error: staffError
  } = await supabase.rpc("session_connect_get_staff_context");

  if (staffError || !staff?.length) {
    $("loading").textContent =
      "Coach access is not enabled for this account.";
    return;
  }

  $("coachName").textContent =
    staff[0].display_name || "JT Coach";
  if (staff[0].role === "owner") {
    const existingLink = document.getElementById("commandCentreLink");
    if (existingLink) {
      existingLink.classList.remove("hidden");
    } else {
      const nav = document.querySelector(".top-actions");
      const link = document.createElement("a");
      link.id = "commandCentreLink";
      link.className = "pill-btn gold";
      link.href = "/performance-hub-command-centre.html";
      link.textContent = "Command Centre";
      nav?.insertBefore(link, nav.firstChild);
    }
  }
  $("todayLabel").textContent = fmtDateLong();

  $("loading").classList.add("hidden");
  $("app").classList.remove("hidden");

  setDefaultStart();

  await Promise.all([
    loadToday(),
    searchPlayers("")
  ]);
}

async function loadToday() {
  const version=++dayLoadVersion;
  const {
    data,
    error
  } = await supabase.rpc(
    "session_connect_get_coach_dashboard",
    { p_day: selectedDay }
  );

  if (error) {
    toast(error.message, true);
    return;
  }

  if(version!==dayLoadVersion)return;
  todaySessions = (data || []).filter(s=>!calendarSessionIds||calendarSessionIds.has(s.session_id));
  renderSessions();
  const dayLabel = fmtDateLong(new Date(`${selectedDay}T12:00:00Z`));
  $("todayLabel").textContent = dayLabel;
  $("sessionLogDay").textContent = dayLabel;
  const requested=new URLSearchParams(location.search).get("session");
  if(requested&&todaySessions.some(s=>s.session_id===requested)){history.replaceState(null,"",`?day=${selectedDay}`);await openSession(requested);}
}

function renderSessions() {
  $("sessionCount").textContent =
    todaySessions.length;

  $("completedCount").textContent =
    todaySessions.filter(
      (s) => s.status === "completed"
    ).length;

  $("mediaCount").textContent =
    todaySessions.reduce(
      (total, s) =>
        total + Number(s.media_count || 0),
      0
    );

  const wrap = $("sessionList");

  if (!todaySessions.length) {
    wrap.innerHTML = `
      <div class="empty">
        No session logs for this day yet.<br>
        Use the calendar above for your bookings. Add a session here to write feedback and upload clips.
      </div>
    `;
    return;
  }

  wrap.innerHTML = todaySessions
    .map(
      (s) => `
      <article class="session-card">
        <div class="session-time">
          <strong>${escapeHtml(fmtTime(s.start_at))}</strong>
          <span>${escapeHtml(s.session_type)}</span>
        </div>

        <div class="session-player">
          <h3>${escapeHtml(s.player_name)}</h3>

          <p>
            ${escapeHtml(s.primary_position)}
            · ${escapeHtml(s.playing_level)}
            ${s.venue ? ` · ${escapeHtml(s.venue)}` : ""}
          </p>

          <div class="tags">
            <span class="tag status ${
              s.status === "completed"
                ? "completed"
                : ""
            }">
              ${escapeHtml(s.status)}
            </span>

            ${
              s.focus
                ? `<span class="tag">${escapeHtml(
                    s.focus
                  )}</span>`
                : ""
            }

            ${
              Number(s.media_count || 0)
                ? `<span class="tag">${Number(
                    s.media_count
                  )} media</span>`
                : ""
            }
          </div>
        </div>

        <button
          class="open-session"
          data-session="${s.session_id}"
        >
          ${
            s.status === "completed"
              ? "Review / Update"
              : "Complete Session"
          }
        </button>
      </article>
    `
    )
    .join("");

  wrap
    .querySelectorAll("[data-session]")
    .forEach((button) =>
      button.addEventListener(
        "click",
        () => openSession(button.dataset.session)
      )
    );
}

async function searchPlayers(
  query,
  target = "playerResults"
) {
  const {
    data,
    error
  } = await supabase.rpc(
    "session_connect_search_players",
    { p_query: query || "" }
  );

  if (error) {
    toast(error.message, true);
    return [];
  }

  renderPlayerResults(data || [], target);
  return data || [];
}

function renderPlayerResults(players, target) {
  const wrap = $(target);

  if (!players.length) {
    wrap.innerHTML = `
      <div class="empty">
        No matching players found.
      </div>
    `;
    return;
  }

  wrap.innerHTML = players
    .map(
      (p) => `
      <div class="player-result">
        <div>
          <strong>${escapeHtml(p.player_name)}</strong>
          <span>
            ${escapeHtml(p.primary_position)}
            · ${escapeHtml(p.playing_level)}
            ${
              p.development_goal
                ? ` · ${escapeHtml(
                    p.development_goal
                  )}`
                : ""
            }
          </span>
        </div>

        <button
          class="select-player"
          data-player="${p.player_user_id}"
          data-name="${escapeHtml(p.player_name)}"
        >
          ${
            target === "newPlayerResults"
              ? "Choose"
              : "View Sessions"
          }
        </button>
      </div>
    `
    )
    .join("");

  wrap
    .querySelectorAll("[data-player]")
    .forEach((button) =>
      button.addEventListener(
        "click",
        () => {
          if (target === "newPlayerResults") {
            $("newPlayerId").value =
              button.dataset.player;

            $("newPlayerName").value =
              button.dataset.name;

            $("newPlayerResults").innerHTML = "";
          } else {
            window.open(
              `/performance-hub-sessions.html?player=${encodeURIComponent(
                button.dataset.player
              )}`,
              "_blank"
            );
          }
        }
      )
    );
}

async function openSession(id) {
  if (savingSession) return;
  const session = todaySessions.find(
    (s) => s.session_id === id
  );

  if (!session) return;

  currentSession = session;

  $("modalPlayerName").textContent =
    session.player_name;

  $("focus").value =
    session.focus || "";

  $("coachFeedback").value =
    session.coach_feedback || "";

  $("nextFocus").value =
    session.next_focus || "";

  $("homework").value =
    session.homework || "";

  const ratings =
    session.ratings || {};

  $("ratingTechnical").value =
    ratings.technical || "";

  $("ratingDecision").value =
    ratings.decision_making || "";

  $("ratingIntensity").value =
    ratings.intensity || "";

  $("ratingConfidence").value =
    ratings.confidence || "";

  mediaJobs = [];
  $("sessionMedia").value = "";
  $("mediaStatus").textContent = "";

  await loadSessionMedia(id);

  $("sessionModal").classList.remove("hidden");
}

async function loadSessionMedia(sessionId) {
  const {
    data,
    error
  } = await supabase
    .from("session_connect_media")
    .select(
      "id,original_name,media_type,storage_path,created_at"
    )
    .eq("session_id", sessionId)
    .order("created_at", { ascending: false });

  if (error) {
    $("mediaList").innerHTML = "";
    return;
  }

  $("mediaList").innerHTML =
    (data || [])
      .map(
        (m) => `
        <div class="media-item">
          <span>
            ${escapeHtml(
              m.original_name || m.media_type
            )}
          </span>
          <span>${escapeHtml(m.media_type)}</span>
        </div>
      `
      )
      .join("");
}

async function saveSession() {
  if (!currentSession || savingSession) return;
  const button = $("saveSession");
  const session = currentSession;
  const controls = [...$("sessionModal").querySelectorAll('button,input,textarea,select')];
  try {
    // Validate inputs; oversized videos are automatically reduced during upload.
    mediaJobs.forEach(job => validateMediaFile(job.file));
    savingSession = true;
    controls.forEach(control => { control.disabled = true; });
    button.textContent = "Saving…";
    const { error } = await supabase.rpc("session_connect_complete_session", {
      p_session_id: session.session_id,
      p_focus: $("focus").value,
      p_coach_feedback: $("coachFeedback").value,
      p_next_focus: $("nextFocus").value,
      p_homework: $("homework").value,
      p_ratings: {
        technical: $("ratingTechnical").value || null,
        decision_making: $("ratingDecision").value || null,
        intensity: $("ratingIntensity").value || null,
        confidence: $("ratingConfidence").value || null
      }
    });
    if (error) throw error;
    for (const [index, job] of mediaJobs.entries()) {
      await uploadSessionMedia(supabase, job, session, currentUser.id, {
        onProgress: ({stage, progress}) => {
          const action = stage === 'compressing'
            ? `Reducing video size${Number.isFinite(progress) ? ` ${Math.round(progress * 100)}%` : ''}`
            : stage === 'attaching' ? 'Saving' : 'Uploading';
          $("mediaStatus").textContent = `${action} · ${index + 1} of ${mediaJobs.length}… Keep this page open.`;
        }
      });
    }
    toast("Session saved. Files are ready for the player/parent.");
    mediaJobs = [];
    $("sessionMedia").value = "";
    $("sessionModal").classList.add("hidden");
    await loadToday();
  } catch (error) {
    $("mediaStatus").textContent = error.message || "Could not finish saving. Please try again.";
    toast($("mediaStatus").textContent, true);
  } finally {
    savingSession = false;
    controls.forEach(control => { control.disabled = false; });
    button.textContent = "Save log";
  }
}

$("sessionMedia").addEventListener("change", event => {
  const previous = mediaJobs;
  mediaJobs = [...event.target.files].map(file => previous.find(job => job.file === file) || { file });
  $("mediaStatus").textContent = mediaJobs.length
    ? `${mediaJobs.length} file${mediaJobs.length === 1 ? '' : 's'} selected. Large videos will be reduced and uploaded automatically.`
    : '';
});

$("searchPlayers")
  .addEventListener(
    "click",
    () =>
      searchPlayers(
        $("playerSearch").value
      )
  );

$("playerSearch")
  .addEventListener(
    "keydown",
    (event) => {
      if (event.key === "Enter") {
        searchPlayers(
          event.currentTarget.value
        );
      }
    }
  );

$("addSession")
  .addEventListener(
    "click",
    () => {
      $("addModal")
        .classList
        .remove("hidden");

      searchPlayers(
        "",
        "newPlayerResults"
      );
    }
  );

$("newPlayerSearch")
  .addEventListener(
    "input",
    (event) => {
      clearTimeout(
        window.__newPlayerTimer
      );

      window.__newPlayerTimer =
        setTimeout(
          () =>
            searchPlayers(
              event.target.value,
              "newPlayerResults"
            ),
          250
        );
    }
  );

$("createSession")
  .addEventListener(
    "click",
    async () => {
      const player =
        $("newPlayerId").value;

      if (
        !player ||
        !$("newStart").value
      ) {
        toast(
          "Choose a player and session time.",
          true
        );
        return;
      }

      const start =
        new Date(
          $("newStart").value
        ).toISOString();

      const {
        error
      } = await supabase.rpc(
        "session_connect_create_session",
        {
          p_player_user_id:
            player,

          p_start_at:
            start,

          p_duration_minutes:
            Number(
              $("newDuration").value
            ),

          p_session_type:
            $("newType").value,

          p_venue:
            $("newVenue").value
        }
      );

      if (error) {
        toast(
          error.message,
          true
        );
        return;
      }

      toast("Session connected.");

      $("addModal")
        .classList
        .add("hidden");

      $("newPlayerId").value = "";
      $("newPlayerName").value = "";

      await loadToday();
    }
  );

$("saveSession")
  .addEventListener(
    "click",
    saveSession
  );

document
  .querySelectorAll("[data-close]")
  .forEach((button) =>
    button.addEventListener(
      "click",
      () =>
        $(button.dataset.close)
          .classList
          .add("hidden")
    )
  );

$("signOut")
  .addEventListener(
    "click",
    async () => {
      await supabase.auth.signOut();
      location.href =
        "/performance-hub-login.html";
    }
  );

load().catch((error) => {
  $("loading").textContent =
    error.message ||
    "Could not load Session Connect.";

  console.error(error);
});

window.addEventListener("jt-calendar-day",event=>{selectedDay=event.detail.day;calendarSessionIds=event.detail.sessionIds?new Set(event.detail.sessionIds):null;if(currentUser)loadToday();});
