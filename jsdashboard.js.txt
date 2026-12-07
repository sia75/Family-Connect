
import { supabase } from "./config.js";

const welcome = document.getElementById("welcome");
const logoutBtn = document.getElementById("logoutBtn");

async function loadAccount() {
  const { data: { user }, error } =
    await supabase.auth.getUser();

  if (error || !user) {
    window.location.replace("index.html");
    return;
  }

  const { data: profile, error: profileError } =
    await supabase
      .from("profiles")
      .select("display_name, role")
      .eq("id", user.id)
      .single();

  if (profileError || !profile) {
    welcome.textContent = "Unable to load profile.";
    return;
  }

  const isAdminPage =
    window.location.pathname.endsWith("dashboard.html");

  if (isAdminPage && profile.role !== "admin") {
    window.location.replace("member.html");
    return;
  }

  if (!isAdminPage && profile.role === "admin") {
    window.location.replace("dashboard.html");
    return;
  }

  welcome.textContent = `Welcome, ${profile.display_name}`;

  const content = document.getElementById(
    isAdminPage ? "adminContent" : "memberContent"
  );

  content.textContent = isAdminPage
    ? "Admin account verified. Family dashboard setup is next."
    : "Your account is verified. Sharing controls setup is next.";
}

logoutBtn.addEventListener("click", async () => {
  await supabase.auth.signOut();
  window.location.replace("index.html");
});

loadAccount();
