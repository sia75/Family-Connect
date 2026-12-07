
import { supabase } from "./config.js";

const $ = (id) => document.getElementById(id);

let currentUser = null;
let cameraStream = null;
let locationWatchId = null;
let lastLocationSent = 0;

async function init() {
  const { data: { user }, error } = await supabase.auth.getUser();

  if (error || !user) {
    location.replace("index.html");
    return;
  }

  currentUser = user;

  const { data: profile, error: profileError } =
    await supabase
      .from("profiles")
      .select("display_name, role")
      .eq("id", user.id)
      .single();

  if (profileError || !profile) {
    alert("Profile could not be loaded.");
    return;
  }

  const isAdmin = location.pathname.endsWith("dashboard.html");

  if (isAdmin && profile.role !== "admin") {
    location.replace("member.html");
    return;
  }

  if (!isAdmin && profile.role === "admin") {
    location.replace("dashboard.html");
    return;
  }

  $("welcome").textContent =
    `Welcome, ${profile.display_name}`;

  if (isAdmin) {
    await loadAdminDashboard();
  } else {
    await loadMemberDashboard();
  }
}

// MEMBER DASHBOARD

async function loadMemberDashboard() {
  const { data: settings, error } = await supabase
    .from("share_settings")
    .select("*")
    .eq("user_id", currentUser.id)
    .single();

  if (error) {
    $("shareStatus").textContent = error.message;
    return;
  }

  $("cameraConsent").checked = settings.camera_enabled;
  $("locationConsent").checked = settings.location_enabled;

  $("shareStatus").textContent =
    "Your sharing preferences are loaded.";

  $("cameraConsent").addEventListener("change", async (event) => {
    const enabled = event.target.checked;

    if (!enabled) stopCameraStream();

    const { error } = await supabase
      .from("share_settings")
      .update({ camera_enabled: enabled })
      .eq("user_id", currentUser.id);

    if (error) {
      event.target.checked = !enabled;
      $("shareStatus").textContent = error.message;
    } else {
      $("shareStatus").textContent =
        `Camera sharing consent: ${enabled ? "ON" : "OFF"}`;
    }
  });

  $("locationConsent").addEventListener("change", async (event) => {
    const enabled = event.target.checked;

    if (!enabled) stopLocationWatch();

    const { error } = await supabase
      .from("share_settings")
      .update({ location_enabled: enabled })
      .eq("user_id", currentUser.id);

    if (error) {
      event.target.checked = !enabled;
      $("shareStatus").textContent = error.message;
    } else {
      $("shareStatus").textContent =
        `Location sharing consent: ${enabled ? "ON" : "OFF"}`;
    }
  });

  $("startCamera").addEventListener("click", startCamera);
  $("stopCamera").addEventListener("click", stopCameraStream);
  $("capturePhoto").addEventListener("click", capturePhoto);

  $("shareLocation").addEventListener("click", startLocationSharing);
  $("stopLocation").addEventListener("click", stopLocationSharing);
}

// CAMERA

async function startCamera() {
  if (!$("cameraConsent").checked) {
    $("cameraStatus").textContent =
      "Enable camera consent first.";
    return;
  }

  try {
    cameraStream = await navigator.mediaDevices.getUserMedia({
      video: { facingMode: "user" },
      audio: false
    });

    $("cameraPreview").srcObject = cameraStream;
    $("cameraStatus").textContent =
      "Camera is active on this device.";
  } catch (error) {
    $("cameraStatus").textContent =
      "Camera error: " + error.message;
  }
}

function stopCameraStream() {
  if (cameraStream) {
    cameraStream.getTracks().forEach(track => track.stop());
    cameraStream = null;
  }

  if ($("cameraPreview")) {
    $("cameraPreview").srcObject = null;
  }

  if ($("cameraStatus")) {
    $("cameraStatus").textContent = "Camera stopped.";
  }
}

async function capturePhoto() {
  if (!cameraStream || !$("cameraConsent").checked) {
    $("cameraStatus").textContent =
      "Start the camera and enable consent first.";
    return;
  }

  const video = $("cameraPreview");

  if (!video.videoWidth) {
    $("cameraStatus").textContent =
      "Camera is not ready yet.";
    return;
  }

  const canvas = document.createElement("canvas");
  canvas.width = video.videoWidth;
  canvas.height = video.videoHeight;

  canvas.getContext("2d").drawImage(
    video, 0, 0, canvas.width, canvas.height
  );

  const blob = await new Promise(resolve =>
    canvas.toBlob(resolve, "image/jpeg", 0.85)
  );

  if (!blob) {
    $("cameraStatus").textContent = "Photo capture failed.";
    return;
  }

  const path =
    `${currentUser.id}/${Date.now()}.jpg`;

  const { error: uploadError } = await supabase.storage
    .from("family-photos")
    .upload(path, blob, {
      contentType: "image/jpeg",
      upsert: false
    });

  if (uploadError) {
    $("cameraStatus").textContent = uploadError.message;
    return;
  }

  const { error: recordError } = await supabase
    .from("photo_records")
    .insert({
      user_id: currentUser.id,
      storage_path: path
    });

  if (recordError) {
    $("cameraStatus").textContent =
      "Photo uploaded, but record failed: " + recordError.message;
    return;
  }

  $("cameraStatus").textContent =
    "Photo captured and securely saved.";
}

// LOCATION

async function saveLocation(position) {
  const now = Date.now();

  // Avoid sending an update more frequently than every 30 seconds.
  if (now - lastLocationSent < 30000) return;

  lastLocationSent = now;

  const { latitude, longitude, accuracy } = position.coords;

  const { error } = await supabase
    .from("location_updates")
    .insert({
      user_id: currentUser.id,
      latitude,
      longitude,
      accuracy
    });

  if (error) {
    $("locationStatus").textContent = error.message;
  } else {
    $("locationStatus").textContent =
      "Your location was shared successfully.";
  }
}

function startLocationSharing() {
  if (!$("locationConsent").checked) {
    $("locationStatus").textContent =
      "Enable location consent first.";
    return;
  }

  if (!navigator.geolocation) {
    $("locationStatus").textContent =
      "Geolocation is not supported.";
    return;
  }

  if (locationWatchId !== null) return;

  $("locationStatus").textContent =
    "Requesting location permission...";

  locationWatchId = navigator.geolocation.watchPosition(
    saveLocation,
    error => {
      $("locationStatus").textContent = error.message;
      stopLocationWatch();
    },
    {
      enableHighAccuracy: true,
      maximumAge: 10000,
      timeout: 20000
    }
  );
}

function stopLocationWatch() {
  if (locationWatchId !== null) {
    navigator.geolocation.clearWatch(locationWatchId);
    locationWatchId = null;
  }

  if ($("locationStatus")) {
    $("locationStatus").textContent =
      "Location sharing stopped on this page.";
  }
}

async function stopLocationSharing() {
  stopLocationWatch();

  $("locationConsent").checked = false;

  const { error } = await supabase
    .from("share_settings")
    .update({ location_enabled: false })
    .eq("user_id", currentUser.id);

  if (error) {
    $("locationStatus").textContent = error.message;
  }
}

// ADMIN DASHBOARD

async function loadAdminDashboard() {
  const [profilesResult, settingsResult, locationsResult] =
    await Promise.all([
      supabase.from("profiles")
        .select("id, display_name, role"),

      supabase.from("share_settings")
        .select("user_id, camera_enabled, location_enabled"),

      supabase.from("location_updates")
        .select("user_id, latitude, longitude, accuracy, recorded_at")
        .order("recorded_at", { ascending: false })
        .limit(100)
    ]);

  const { data: profiles, error: profileError } = profilesResult;
  const { data: settings, error: settingsError } = settingsResult;
  const { data: locations, error: locationError } = locationsResult;

  if (profileError || settingsError || locationError) {
    $("adminContent").textContent =
      "Dashboard error: " +
      (profileError?.message ||
       settingsError?.message ||
       locationError?.message);
    return;
  }

  const settingsByUser = new Map(
    settings.map(item => [item.user_id, item])
  );

  const latestLocations = new Map();

  locations.forEach(item => {
    if (!latestLocations.has(item.user_id)) {
      latestLocations.set(item.user_id, item);
    }
  });

  $("adminContent").replaceChildren();

  profiles.forEach(profile => {
    const setting = settingsByUser.get(profile.id);

    const card = document.createElement("div");
    card.className = "member-card";

    const name = document.createElement("strong");
    name.textContent = profile.display_name;

    const role = document.createElement("p");
    role.textContent = `Role: ${profile.role}`;

    const camera = document.createElement("p");
    camera.textContent =
      `Camera consent: ${setting?.camera_enabled ? "ON" : "OFF"}`;

    const gps = document.createElement("p");
    gps.textContent =
      `Location consent: ${setting?.location_enabled ? "ON" : "OFF"}`;

    card.append(name, role, camera, gps);
    $("adminContent").append(card);
  });

  $("locationContent").replaceChildren();

  latestLocations.forEach((item, userId) => {
    const profile = profiles.find(p => p.id === userId);
    const setting = settingsByUser.get(userId);

    if (!setting?.location_enabled) return;

    const card = document.createElement("div");
    card.className = "member-card";

    const name = document.createElement("strong");
    name.textContent = profile?.display_name || "Family Member";

    const map = document.createElement("a");
    map.href =
      `https://www.google.com/maps?q=${item.latitude},${item.longitude}`;
    map.target = "_blank";
    map.rel = "noopener noreferrer";
    map.textContent = "Open shared location in Google Maps";

    const time = document.createElement("p");
    time.textContent =
      `Last update: ${new Date(item.recorded_at).toLocaleString()}`;

    card.append(name, time, map);
    $("locationContent").append(card);
  });

  if (!$("locationContent").children.length) {
    $("locationContent").textContent =
      "No currently shared locations available.";
  }
}

$("logoutBtn").addEventListener("click", async () => {
  stopCameraStream();
  stopLocationWatch();
  
if (adminChannel) {
  await supabase.removeChannel(adminChannel);
}
  await supabase.auth.signOut();
  location.replace("index.html");
});

if ($("refreshDashboard")) {
  $("refreshDashboard").addEventListener(
    "click", loadAdminDashboard
  );
}

init(
// ==================================
// FAMILY CONNECT ADMIN PHOTO GALLERY
// ==================================

async function loadAdminGallery() {
  const gallery = $("photoGallery");

  gallery.replaceChildren();

  const { data: photos, error } = await supabase
    .from("photo_records")
    .select("id, user_id, storage_path, created_at")
    .order("created_at", { ascending: false })
    .limit(50);

  if (error) {
    gallery.textContent = error.message;
    return;
  }

  if (!photos.length) {
    gallery.textContent = "No shared photos yet.";
    return;
  }

  const { data: profiles } = await supabase
    .from("profiles")
    .select("id, display_name");

  const names = new Map(
    (profiles || []).map(p => [p.id, p.display_name])
  );

  gallery.style.display = "grid";
  gallery.style.gridTemplateColumns =
    "repeat(auto-fit,minmax(130px,1fr))";
  gallery.style.gap = "12px";

  for (const photo of photos) {
    const { data, error: urlError } = await supabase.storage
      .from("family-photos")
      .createSignedUrl(photo.storage_path, 60);

    if (urlError || !data?.signedUrl) continue;

    const card = document.createElement("div");
    card.className = "member-card";

    const img = document.createElement("img");
    img.src = data.signedUrl;
    img.alt = "Shared family photo";
    img.loading = "lazy";
    img.style.width = "100%";
    img.style.borderRadius = "10px";
    img.style.aspectRatio = "1";
    img.style.objectFit = "cover";

    const caption = document.createElement("p");
    caption.textContent =
      `${names.get(photo.user_id) || "Family Member"} · ` +
      new Date(photo.created_at).toLocaleDateString();

    card.append(img, caption);
    gallery.append(card);
  }
}

// ==================================
// INTERACTIVE FAMILY LOCATION MAP
// ==================================

let familyMap = null;
let familyMarkers = [];

function initFamilyMap() {
  if (!window.L || !$("familyMap")) return;

  familyMap = L.map("familyMap").setView([23.8103, 90.4125], 6);

  L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
    attribution: "&copy; OpenStreetMap contributors",
    maxZoom: 19
  }).addTo(familyMap);

  loadAdminMap();
}

async function loadAdminMap() {
  if (!familyMap) return;

  const [locationsResult, settingsResult, profilesResult] =
    await Promise.all([
      supabase.from("location_updates")
        .select("user_id, latitude, longitude, recorded_at")
        .order("recorded_at", { ascending: false })
        .limit(200),

      supabase.from("share_settings")
        .select("user_id, location_enabled"),

      supabase.from("profiles")
        .select("id, display_name")
    ]);

  const { data: locations, error } = locationsResult;

  if (error) {
    $("mapStatus").textContent = error.message;
    return;
  }

  const settings = new Map(
    (settingsResult.data || []).map(s => [s.user_id, s])
  );

  const profiles = new Map(
    (profilesResult.data || []).map(p => [p.id, p])
  );

  familyMarkers.forEach(marker => familyMap.removeLayer(marker));
  familyMarkers = [];

  const latest = new Map();

  (locations || []).forEach(location => {
    if (!latest.has(location.user_id)) {
      latest.set(location.user_id, location);
    }
  });

  latest.forEach((item, userId) => {
    if (!settings.get(userId)?.location_enabled) return;

    const profile = profiles.get(userId);
    const name = profile?.display_name || "Family Member";

    const marker = L.marker([
      item.latitude,
      item.longitude
    ]).addTo(familyMap);

    marker.bindPopup(
      `${name}<br>Updated: ${
        new Date(item.recorded_at).toLocaleString()
      }`
    );

    familyMarkers.push(marker);
  });

  if (familyMarkers.length) {
    const group = L.featureGroup(familyMarkers);
    familyMap.fitBounds(group.getBounds(), { padding: [30, 30] });
    $("mapStatus").textContent =
      `${familyMarkers.length} currently shared location(s).`;
  } else {
    $("mapStatus").textContent =
      "No family members are currently sharing location.";
  }
}

// ==================================
// ADMIN REALTIME UPDATES
// ==================================

function setupAdminRealtime() {
  const channel = supabase
    .channel("family-connect-admin-updates")

    .on(
      "postgres_changes",
      { event: "*", schema: "public", table: "profiles" },
      () => refreshAdminData()
    )

    .on(
      "postgres_changes",
      { event: "*", schema: "public", table: "share_settings" },
      () => refreshAdminData()
    )

    .on(
      "postgres_changes",
      { event: "*", schema: "public", table: "location_updates" },
      () => refreshAdminData()
    )

    .on(
      "postgres_changes",
      { event: "*", schema: "public", table: "photo_records" },
      () => refreshAdminData()
    )

    .subscribe(status => {
      $("realtimeStatus").textContent =
        `Realtime status: ${status}`;
    });

  return channel;
}

let refreshTimer;

function refreshAdminData() {
  clearTimeout(refreshTimer);

  refreshTimer = setTimeout(async () => {
   
if (isAdmin) {
  await loadAdminDashboard();
  await loadAdminGallery();
  initFamilyMap();
  setupAdminRealtime();
} else {
  await loadMemberDashboard();
}
);
}
