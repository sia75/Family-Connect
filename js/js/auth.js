
import { supabase } from "./config.js";

const form = document.getElementById("loginForm");
const message = document.getElementById("message");
const button = document.getElementById("loginBtn");

form.addEventListener("submit", async (event) => {
  event.preventDefault();

  const email = document.getElementById("email").value.trim();
  const password = document.getElementById("password").value;

  button.disabled = true;
  button.textContent = "Signing in...";
  message.textContent = "";

  try {
    const { data, error } = await supabase.auth.signInWithPassword({
      email,
      password
    });

    if (error) throw error;

    const { data: profile, error: profileError } =
      await supabase
        .from("profiles")
        .select("role, display_name")
        .eq("id", data.user.id)
        .single();

    if (profileError) throw profileError;

    if (profile.role === "admin") {
      window.location.href = "dashboard.html";
    } else {
      window.location.href = "member.html";
    }

  } catch (error) {
    message.textContent = error.message;
    message.className = "error";
  } finally {
    button.disabled = false;
    button.textContent = "Sign In";
  }
});
