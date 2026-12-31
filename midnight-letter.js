const OPEN_AT = Date.UTC(2026, 11, 31, 16, 0, 0);

const app = document.getElementById("app");
const sky = document.getElementById("sky");

let timer;
let mine = false;
let current = null;
let draft = {
  to: "",
  from: "",
  msg: "",
};

const envelopeMarkup = `
  <svg viewBox="0 0 320 220" aria-hidden="true">
    <rect x="10" y="20" width="300" height="190" rx="4" fill="#eee0c0"/>
    <path d="M10 210 160 105 310 210Z" fill="#e6d5b0"/>
    <path d="M10 22 160 140 310 22Z" fill="#f6ecd4" stroke="#cbb789"/>
    <rect x="10" y="132" width="300" height="7" fill="#3f7d70"/>
    <g fill="#3f7d70">
      <ellipse cx="88" cy="128" rx="14" ry="6" transform="rotate(-30 88 128)"/>
      <ellipse cx="112" cy="148" rx="14" ry="6" transform="rotate(25 112 148)"/>
      <ellipse cx="212" cy="124" rx="14" ry="6" transform="rotate(20 212 124)"/>
      <ellipse cx="236" cy="148" rx="14" ry="6" transform="rotate(-20 236 148)"/>
    </g>
    <g fill="#fffaf0" stroke="#fffaf0" stroke-width="7" stroke-linecap="round"
      stroke-dasharray="0 9">
      <circle cx="100" cy="138" r="7"/>
      <circle cx="222" cy="135" r="7"/>
    </g>
    <g fill="#e0a83f">
      <circle cx="100" cy="138" r="4"/>
      <circle cx="222" cy="135" r="4"/>
    </g>
    <circle cx="160" cy="135" r="31" fill="#a82f2a"/>
    <circle cx="160" cy="135" r="21" fill="none" stroke="#d9746a" stroke-width="2"/>
    <path d="M160 121v14l9 6" fill="none" stroke="#f7d9c8"
      stroke-width="3" stroke-linecap="round"/>
  </svg>
`;

function bytesToBase64Url(bytes) {
  let binary = "";

  for (let index = 0; index < bytes.length; index += 8192) {
    binary += String.fromCharCode(...bytes.subarray(index, index + 8192));
  }

  return btoa(binary)
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/g, "");
}

function bytesFromBase64Url(encoded) {
  const normalized = encoded.replace(/-/g, "+").replace(/_/g, "/");
  const padded = normalized + "=".repeat((4 - normalized.length % 4) % 4);
  const binary = atob(padded);

  return Uint8Array.from(binary, (character) =>
    character.charCodeAt(0)
  );
}

async function encodeLetter(letter) {
  const text = JSON.stringify([letter.to, letter.from, letter.msg]);
  const bytes = new TextEncoder().encode(text);

  if ("CompressionStream" in window) {
    const stream = new Blob([bytes])
      .stream()
      .pipeThrough(new CompressionStream("deflate"));
    const compressed = new Uint8Array(
      await new Response(stream).arrayBuffer()
    );

    return `z${bytesToBase64Url(compressed)}`;
  }

  return `b${bytesToBase64Url(bytes)}`;
}

async function decodeLetter(hash) {
  try {
    if (hash.startsWith("#z") && "DecompressionStream" in window) {
      const bytes = bytesFromBase64Url(hash.slice(2));
      const stream = new Blob([bytes])
        .stream()
        .pipeThrough(new DecompressionStream("deflate"));
      const decompressed = new Uint8Array(
        await new Response(stream).arrayBuffer()
      );
      const [to, from, msg] = JSON.parse(
        new TextDecoder("utf-8", { fatal: true }).decode(decompressed)
      );

      return {
        to: String(to),
        from: String(from),
        msg: String(msg),
      };
    }

    if (hash.startsWith("#b")) {
      const bytes = bytesFromBase64Url(hash.slice(2));
      const [to, from, msg] = JSON.parse(
        new TextDecoder("utf-8", { fatal: true }).decode(bytes)
      );

      return {
        to: String(to),
        from: String(from),
        msg: String(msg),
      };
    }

    if (!/^#l([0-9a-f]{2})+$/.test(hash)) {
      return null;
    }

    const hex = hash.slice(2);
    const bytes = new Uint8Array(
      hex.match(/.{2}/g).map((pair) => parseInt(pair, 16))
    );
    const [to, from, msg] = JSON.parse(
      new TextDecoder("utf-8", { fatal: true }).decode(bytes)
    );

    return {
      to: String(to),
      from: String(from),
      msg: String(msg),
    };
  } catch {
    return null;
  }
}

function getTimeLeft(now) {
  const seconds = Math.max(0, Math.ceil((OPEN_AT - now) / 1000));
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor(seconds / 60) % 60;
  const remainingSeconds = seconds % 60;

  return [hours, minutes, remainingSeconds]
    .map((number) => String(number).padStart(2, "0"))
    .join(":");
}

function createElement(tagName, text, className) {
  const element = document.createElement(tagName);

  if (text != null) {
    element.textContent = text;
  }

  if (className) {
    element.className = className;
  }

  return element;
}

async function copyText(text, button, successText, defaultText) {
  try {
    await navigator.clipboard.writeText(text);
    button.textContent = successText;
  } catch {
    const temporaryField = document.createElement("textarea");
    temporaryField.value = text;
    temporaryField.style.position = "fixed";
    temporaryField.style.opacity = "0";
    document.body.append(temporaryField);
    temporaryField.select();

    if (document.execCommand("copy")) {
      button.textContent = successText;
    } else {
      button.textContent = "Select and copy manually";
    }

    temporaryField.remove();

    window.setTimeout(() => {
      button.textContent = defaultText;
    }, 2000);
  }
}

function showComposer() {
  app.innerHTML = `
    <form class="paper" id="letter-form">

      <label for="to">To</label>
      <input id="to" required placeholder="their name"
        autocomplete="off">

      <label for="msg">Your letter</label>
      <textarea id="msg" required
        placeholder="The thing you want them to read first in 2027"></textarea>

      <label for="from">From</label>
      <input id="from" placeholder="your name"
        autocomplete="off">

      <button type="submit">Seal it</button>
    </form>
    <p class="soft">
      Opens January 1, 2027, 12:00 AM (Philippine time)
    </p>
  `;

  for (const key of ["to", "msg", "from"]) {
    const field = document.getElementById(key);
    field.value = draft[key];
    field.oninput = () => {
      draft[key] = field.value;
    };
  }

  document.getElementById("letter-form").onsubmit = async (event) => {
    event.preventDefault();

    const to = draft.to.trim();
    const msg = draft.msg.trim();

    if (!to || !msg) {
      return;
    }

    mine = true;
    current = {
      to,
      from: draft.from.trim(),
      msg,
    };

    try {
      const hash = `#${await encodeLetter(current)}`;
      history.replaceState(null, "", hash);
    } catch {
      // The current page can still show the sealed letter.
    }

    showSealedLetter();
  };
}

function showSealedLetter() {
  clearInterval(timer);

  app.innerHTML = `
    <button class="env" id="env" aria-label="Open the envelope">
      ${envelopeMarkup}
    </button>
    <p class="soft">a letter for</p>
    <p class="name" id="recipient"></p>
    <div class="clock" id="clock"></div>
    <p class="soft" id="status" role="status">opens at midnight</p>
  `;

  document.getElementById("recipient").textContent = current.to;

  const envelope = document.getElementById("env");
  const clock = document.getElementById("clock");
  const status = document.getElementById("status");

  envelope.onclick = () => {
    if (Date.now() >= OPEN_AT) {
      showOpenedLetter();
      return;
    }

    envelope.classList.remove("shake");
    void envelope.offsetWidth;
    envelope.classList.add("shake");
    status.textContent = "Not yet. No peeking until midnight.";
  };

  if (mine) {
    showSharePanel();
  }

  const updateCountdown = () => {
    const now = Date.now();
    clock.textContent = getTimeLeft(now);

    if (now >= OPEN_AT) {
      clearInterval(timer);
      status.textContent = "It is 2027. Tap the envelope to open it.";
    }
  };

  updateCountdown();
  timer = setInterval(updateCountdown, 250);
}

async function showSharePanel() {
  const code = `#${await encodeLetter(current)}`;
  const panel = createElement("div", null, "share");
  panel.append(
    createElement(
      "p",
      "Generate a personalized link below for each recipient. Links contain the letter text and are not encrypted, so anyone with a link can read it."
    )
  );

  const previewButton = createElement("button", "Preview letter");
  previewButton.type = "button";
  previewButton.onclick = () => showOpenedLetter(true);

  const codeField = createElement("input", null, "code");
  codeField.readOnly = true;
  codeField.value = code;
  codeField.setAttribute("aria-label", "Letter code");

  const copyButton = createElement("button", "Copy letter code");
  copyButton.type = "button";
  copyButton.onclick = () => {
    const showCopyFallback = () => {
      codeField.select();
      copyButton.textContent = "Selected. Copy it from the box.";
    };

    try {
      navigator.clipboard.writeText(code).then(
        () => {
          copyButton.textContent = "Copied";
        },
        showCopyFallback
      );
    } catch {
      showCopyFallback();
    }
  };

  const anotherLetterButton = createElement(
    "button",
    "Write another letter",
    "quiet"
  );
  anotherLetterButton.type = "button";
  anotherLetterButton.onclick = () => {
    mine = false;
    clearInterval(timer);
    draft = {
      to: "",
      from: "",
      msg: "",
    };
    current = null;

    try {
      history.replaceState(null, "", "#write");
    } catch {
      // Route to the composer below even if history cannot be updated.
    }

    showComposer();
  };

  const recipientHeading = createElement("label", "Recipient names");
  recipientHeading.htmlFor = "recipient-list";

  const recipientList = createElement("textarea", null, "recipient-list");
  recipientList.id = "recipient-list";
  recipientList.rows = 4;
  recipientList.placeholder = "Family\nFriends\nMom\nMy love";

  const generateButton = createElement("button", "Generate links");
  generateButton.type = "button";

  const generatedLinks = createElement("div", null, "generated-links");

  generateButton.onclick = async () => {
    const names = [...new Set(
      recipientList.value
        .split(/[\n,]+/)
        .map((name) => name.trim())
        .filter(Boolean)
    )];

    generatedLinks.replaceChildren();

    if (names.length === 0) {
      generatedLinks.append(
        createElement("p", "Enter at least one recipient name.", "soft")
      );
      return;
    }

    const allLinks = [];
    const baseUrl = location.href.split("#")[0];

    for (const name of names) {
      const link = `${baseUrl}#${await encodeLetter({
        ...current,
        to: name,
      })}`;
      allLinks.push(`${name}: ${link}`);

      const row = createElement("div", null, "link-row");
      row.append(createElement("strong", name));

      const linkField = createElement("input", null, "code");
      linkField.readOnly = true;
      linkField.value = link;
      linkField.setAttribute("aria-label", `Link for ${name}`);

      const copyLinkButton = createElement("button", "Copy link");
      copyLinkButton.type = "button";
      copyLinkButton.onclick = () => copyText(
        link,
        copyLinkButton,
        "Copied",
        "Copy link"
      );

      row.append(linkField, copyLinkButton);
      generatedLinks.append(row);
    }

    const copyAllButton = createElement("button", "Copy all links");
    copyAllButton.type = "button";
    copyAllButton.onclick = () => copyText(
      allLinks.join("\n\n"),
      copyAllButton,
      "All links copied",
      "Copy all links"
    );

    generatedLinks.append(copyAllButton);
  };

  panel.append(
    previewButton,
    codeField,
    copyButton,
    recipientHeading,
    recipientList,
    generateButton,
    generatedLinks,
    anotherLetterButton
  );
  app.append(panel);
}

function showOpenedLetter(isPreview = false) {
  clearInterval(timer);
  app.innerHTML = "<h1>Happy New Year 2027</h1>";

  const letter = createElement("div", null, "paper");
  letter.append(
    createElement("div", `Dear ${current.to},`, "body"),
    createElement("div", current.msg, "body")
  );

  if (current.from) {
    letter.append(
      createElement("div", `From, ${current.from}`, "body")
    );
  }

  app.append(letter);

  if (isPreview) {
    app.append(
      createElement("p", "Preview only. Your recipients' letters remain sealed.", "soft")
    );

    const returnButton = createElement("button", "Back to sealed letter", "quiet");
    returnButton.type = "button";
    returnButton.onclick = showSealedLetter;
    app.append(returnButton);
    return;
  }

  startFireworks();
}

function startFireworks() {
  if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
    return;
  }

  const context = sky.getContext("2d");
  const resizeCanvas = () => {
    const scale = Math.min(window.devicePixelRatio || 1, 2);
    sky.width = Math.round(window.innerWidth * scale);
    sky.height = Math.round(window.innerHeight * scale);
    sky.style.width = `${window.innerWidth}px`;
    sky.style.height = `${window.innerHeight}px`;
    context.setTransform(scale, 0, 0, scale, 0, 0);
  };

  resizeCanvas();
  window.addEventListener("resize", resizeCanvas);

  let particles = [];
  let frame = 0;

  const animate = () => {
    if (frame % 28 === 0 && frame < 280) {
      const x = Math.random() * window.innerWidth;
      const y = Math.random() * window.innerHeight * 0.55;
      const hue = Math.random() * 360;

      for (let index = 0; index < 60; index += 1) {
        const angle = Math.random() * Math.PI * 2;
        const speed = 1 + Math.random() * 4;

        particles.push({
          x,
          y,
          dx: Math.cos(angle) * speed,
          dy: Math.sin(angle) * speed,
          life: 70,
          hue,
        });
      }
    }

    context.clearRect(0, 0, window.innerWidth, window.innerHeight);
    particles = particles.filter((particle) => particle.life-- > 0);

    for (const particle of particles) {
      particle.x += particle.dx;
      particle.y += particle.dy;
      particle.dy += 0.05;
      particle.dx *= 0.98;
      context.fillStyle =
        `hsla(${particle.hue}, 90%, 65%, ${particle.life / 70})`;
      context.fillRect(particle.x, particle.y, 3, 3);
    }

    frame += 1;

    if (frame < 360) {
      requestAnimationFrame(animate);
    } else {
      context.clearRect(0, 0, window.innerWidth, window.innerHeight);
    }
  };

  animate();
}

async function route() {
  clearInterval(timer);
  mine = false;
  current = await decodeLetter(location.hash);

  if (current) {
    showSealedLetter();
  } else {
    showComposer();
  }
}

window.addEventListener("hashchange", route);
route();
