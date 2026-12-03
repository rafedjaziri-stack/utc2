// Idea board.
// Demo mode: config.js still holds placeholders, data is saved in this browser.
// Live mode: config.js holds your Supabase values, data is saved in Supabase.

const DEMO = !SUPABASE_URL.startsWith("https://");
const db = DEMO ? null : supabase.createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY);
let user = null;
let sortBy = "votes"; // "votes" | "newest"
let renderSeq = 0;
const pendingVotes = new Set();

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

// ---------- Ideas and votes: read, add, vote, delete ----------

function demoIdeas() {
  return JSON.parse(localStorage.getItem("demo-ideas") || "[]");
}

function demoVotes() {
  return JSON.parse(localStorage.getItem("demo-votes") || "[]");
}

function enrichAndSortIdeas(rawIdeas) {
  const votesByDemo = DEMO ? demoVotes() : null;
  const enriched = rawIdeas.map((idea) => {
    const voters = DEMO
      ? votesByDemo.filter((v) => v.idea_id === idea.id).map((v) => v.user_id)
      : (idea.votes || []).map((v) => v.user_id);
    return {
      ...idea,
      voteCount: voters.length,
      votedByMe: voters.includes(user.id)
    };
  });

  enriched.sort((a, b) => {
    if (sortBy === "votes" && b.voteCount !== a.voteCount) {
      return b.voteCount - a.voteCount;
    }
    return new Date(b.created_at) - new Date(a.created_at);
  });

  return enriched;
}

async function listIdeas() {
  if (DEMO) return enrichAndSortIdeas(demoIdeas());
  const { data, error } = await db
    .from("ideas")
    .select("*, votes(user_id)")
    .order("created_at", { ascending: false });
  if (error) showError(error.message);
  return enrichAndSortIdeas(data || []);
}

async function addIdea(title, body) {
  const idea = { title: title, body: body };
  if (DEMO) {
    const ideas = demoIdeas();
    ideas.unshift({
      ...idea,
      author: displayName(user),
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      user_id: user.id,
      created_at: new Date().toISOString()
    });
    localStorage.setItem("demo-ideas", JSON.stringify(ideas));
    return true;
  }
  // The database fills user_id and author from the signed-in user (setup.sql).
  const { error } = await db.from("ideas").insert(idea);
  if (error) showError(error.message);
  return !error;
}

async function toggleVote(idea) {
  if (pendingVotes.has(idea.id)) return;
  showError("");
  pendingVotes.add(idea.id);
  try {
    if (DEMO) {
      const votes = demoVotes();
      const nextVotes = idea.votedByMe
        ? votes.filter((v) => !(v.idea_id === idea.id && v.user_id === user.id))
        : [...votes, { idea_id: idea.id, user_id: user.id }];
      localStorage.setItem("demo-votes", JSON.stringify(nextVotes));
    } else if (idea.votedByMe) {
      const { error } = await db
        .from("votes")
        .delete()
        .eq("idea_id", idea.id)
        .eq("user_id", user.id);
      if (error) showError(error.message);
    } else {
      const { error } = await db.from("votes").insert({ idea_id: idea.id });
      if (error) showError(error.message);
    }
  } finally {
    pendingVotes.delete(idea.id);
    render();
  }
}

async function deleteIdea(id) {
  if (DEMO) {
    localStorage.setItem("demo-ideas", JSON.stringify(demoIdeas().filter((i) => i.id !== id)));
    localStorage.setItem("demo-votes", JSON.stringify(demoVotes().filter((v) => v.idea_id !== id)));
    return;
  }
  // Row Level Security only lets you delete your own ideas.
  const { error } = await db.from("ideas").delete().eq("id", id);
  if (error) showError(error.message);
}

// ---------- Show everything on the page ----------

function updateSortButtons() {
  const byVotes = sortBy === "votes";
  el("sort-votes").classList.toggle("secondary", !byVotes);
  el("sort-votes").setAttribute("aria-pressed", String(byVotes));
  el("sort-newest").classList.toggle("secondary", byVotes);
  el("sort-newest").setAttribute("aria-pressed", String(!byVotes));
}

async function render() {
  const seq = ++renderSeq;
  el("demo-banner").hidden = !DEMO;
  el("sign-in-demo").hidden = !DEMO || !!user;
  el("auth-form").hidden = DEMO;
  el("sign-out").hidden = !user;
  el("signed-out").hidden = !!user;
  el("signed-in").hidden = !user;
  el("refresh").hidden = DEMO || !user;
  el("user-name").textContent = user ? displayName(user) : "";
  if (!user) return;

  updateSortButtons();
  const ideas = await listIdeas();
  if (seq !== renderSeq) return;

  const list = el("ideas");
  list.replaceChildren(); // empty the list
  el("idea-count").textContent = ideas.length ? `(${ideas.length})` : "";
  el("empty").hidden = ideas.length > 0;

  for (const idea of ideas) {
    const item = el("idea-template").content.cloneNode(true);
    const voteBtn = item.querySelector(".vote-btn");
    voteBtn.classList.toggle("voted", idea.votedByMe);
    voteBtn.setAttribute("aria-pressed", String(idea.votedByMe));
    voteBtn.setAttribute(
      "aria-label",
      `${idea.votedByMe ? "Remove vote for" : "Vote for"} ${idea.title} (${idea.voteCount} ${idea.voteCount === 1 ? "vote" : "votes"})`
    );
    voteBtn.disabled = pendingVotes.has(idea.id);
    voteBtn.querySelector(".vote-count").textContent = String(idea.voteCount);
    voteBtn.addEventListener("click", () => toggleVote(idea));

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
el("sort-votes").addEventListener("click", () => {
  sortBy = "votes";
  render();
});
el("sort-newest").addEventListener("click", () => {
  sortBy = "newest";
  render();
});
el("refresh").addEventListener("click", () => {
  showError("");
  render();
});

el("idea-form").addEventListener("submit", async (event) => {
  event.preventDefault(); // stay on the page
  showError("");
  const form = event.target;
  const title = el("title").value.trim();
  const body = el("body").value.trim();
  if (!title || !body) {
    showError("Please enter both a title and a description.");
    return;
  }
  const ok = await addIdea(title, body);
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
