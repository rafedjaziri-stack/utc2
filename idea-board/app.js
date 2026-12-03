// Idea board.
// Demo mode: config.js still holds placeholders, data is saved in this browser.
// Live mode: config.js holds your Supabase values, data is saved in Supabase.

const DEMO = !SUPABASE_URL.startsWith("https://");
const db = DEMO ? null : supabase.createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY);
let user = null;

function el(id) {
  return document.getElementById(id);
}

// Shows an error message from Supabase, or clears it with "".
function showError(text) {
  el("message").textContent = text;
}

// The name shown next to an idea: the name if there is one, else the email.
function displayName(person) {
  return person.user_metadata.full_name || person.email;
}

// ---------- Sign up, sign in and sign out ----------

async function loadUser() {
  if (DEMO) {
    user = JSON.parse(localStorage.getItem("demo-user"));
    return;
  }
  const { data } = await db.auth.getSession();
  user = data.session ? data.session.user : null;
}

function demoSignIn() {
  user = { id: "demo-user", email: "demo@example.com", user_metadata: { full_name: "Demo user" } };
  localStorage.setItem("demo-user", JSON.stringify(user));
  render();
}

// Live mode: the Sign up and Sign in buttons of the email form.
async function signUpOrIn(event) {
  event.preventDefault(); // stay on the page
  showError("");
  const login = { email: el("email").value.trim(), password: el("password").value };
  const { data, error } = event.submitter.id === "sign-up"
    ? await db.auth.signUp(login)
    : await db.auth.signInWithPassword(login);
  if (error) return showError(error.message);
  // No session after Sign up: "Confirm email" is still on in Supabase.
  if (!data.session) return showError("Account created, but not signed in: turn off Confirm email in Supabase.");
  event.target.reset();
}

async function signOut() {
  if (DEMO) localStorage.removeItem("demo-user");
  else await db.auth.signOut();
  user = null;
  showError("");
  render();
}

// ---------- Ideas: read, add, delete ----------

function demoIdeas() {
  return JSON.parse(localStorage.getItem("demo-ideas") || "[]");
}

async function listIdeas() {
  if (DEMO) return demoIdeas();
  const { data, error } = await db.from("ideas").select("*").order("created_at", { ascending: false });
  if (error) showError(error.message);
  return data || [];
}

async function addIdea(title, body) {
  const idea = { title: title, body: body };
  if (DEMO) {
    const ideas = demoIdeas();
    ideas.unshift({ ...idea, author: displayName(user), id: String(Date.now()), user_id: user.id, created_at: new Date().toISOString() });
    localStorage.setItem("demo-ideas", JSON.stringify(ideas));
    return true;
  }
  // The database fills user_id and author from the signed-in user (setup.sql).
  const { error } = await db.from("ideas").insert(idea);
  if (error) showError(error.message);
  return !error;
}

async function deleteIdea(id) {
  if (DEMO) {
    localStorage.setItem("demo-ideas", JSON.stringify(demoIdeas().filter((i) => i.id !== id)));
    return;
  }
  // Row Level Security only lets you delete your own ideas.
  const { error } = await db.from("ideas").delete().eq("id", id);
  if (error) showError(error.message);
}

// ---------- Show everything on the page ----------

async function render() {
  el("demo-banner").hidden = !DEMO;
  el("sign-in-demo").hidden = !DEMO || !!user;
  el("auth-form").hidden = DEMO;
  el("sign-out").hidden = !user;
  el("signed-out").hidden = !!user;
  el("signed-in").hidden = !user;
  el("user-name").textContent = user ? displayName(user) : "";
  if (!user) return;

  const ideas = await listIdeas();
  const list = el("ideas");
  list.replaceChildren(); // empty the list
  el("empty").hidden = ideas.length > 0;

  for (const idea of ideas) {
    const item = el("idea-template").content.cloneNode(true);
    item.querySelector(".idea-title").textContent = idea.title;
    item.querySelector(".idea-body").textContent = idea.body;
    item.querySelector(".idea-meta").textContent =
      idea.author + ", " + new Date(idea.created_at).toLocaleString();
    const button = item.querySelector(".delete");
    if (idea.user_id === user.id) {
      button.setAttribute("aria-label", "Delete idea: " + idea.title);
      button.addEventListener("click", async () => {
        await deleteIdea(idea.id);
        render();
      });
    } else {
      button.remove(); // not your idea: no delete button
    }
    list.appendChild(item);
  }
}

// ---------- Start ----------

el("sign-in-demo").addEventListener("click", demoSignIn);
el("auth-form").addEventListener("submit", signUpOrIn);
el("sign-out").addEventListener("click", signOut);

el("idea-form").addEventListener("submit", async (event) => {
  event.preventDefault(); // stay on the page
  showError("");
  const form = event.target;
  const ok = await addIdea(el("title").value.trim(), el("body").value.trim());
  if (ok) form.reset();
  render();
});

if (!DEMO) {
  // Runs after sign-up, sign-in and sign-out.
  db.auth.onAuthStateChange((event, session) => {
    user = session ? session.user : null;
    setTimeout(render, 0); // supabase-js advises no awaited calls inside this callback
  });
}

loadUser().then(render);
