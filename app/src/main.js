import { Connection, PublicKey, SystemProgram } from "@solana/web3.js";
import { Program, AnchorProvider, BN } from "@coral-xyz/anchor";
import { Buffer } from "buffer";
import idl from "./idl.json";
import "./style.css";

window.Buffer = Buffer;

const PROGRAM_ID = new PublicKey(
  "3dtsAQu6Gd8cWZ33EM4i1dmtDyXsH8QCGWt1dvwFEwWx"
);

const NETWORKS = {
  localnet: "http://localhost:8899",
  devnet: "https://api.devnet.solana.com",
};

let provider = null;
let program = null;
let connection = new Connection(NETWORKS.localnet);
let selectedNetwork = "localnet";

// --- DOM Elements ---
const connectBtn = document.getElementById("connect-btn");
const walletAddress = document.getElementById("wallet-address");
const networkSelect = document.getElementById("network-select");
const setForm = document.getElementById("set-form");
const fetchBtn = document.getElementById("fetch-btn");
const statusEl = document.getElementById("status");
const favoritesDisplay = document.getElementById("favorites-display");

// --- Network Switch ---
networkSelect.addEventListener("change", (e) => {
  selectedNetwork = e.target.value;
  connection = new Connection(NETWORKS[selectedNetwork]);
  if (provider) {
    connectWallet();
  }
});

// --- Wallet Connection ---
connectBtn.addEventListener("click", connectWallet);

async function connectWallet() {
  if (!window.solana?.isPhantom) {
    showStatus("Please install the Phantom wallet extension.", "error");
    return;
  }

  try {
    const resp = await window.solana.connect();
    connection = new Connection(NETWORKS[selectedNetwork], "confirmed");

    provider = new AnchorProvider(connection, window.solana, {
      commitment: "confirmed",
    });

    program = new Program(idl, PROGRAM_ID, provider);

    const pubkey = resp.publicKey.toString();
    walletAddress.textContent = pubkey.slice(0, 4) + "..." + pubkey.slice(-4);
    connectBtn.textContent = "Connected";
    connectBtn.classList.add("connected");

    showStatus("Wallet connected!", "success");
    fetchFavorites();
  } catch (err) {
    showStatus("Connection failed: " + err.message, "error");
  }
}

// --- Set Favorites ---
setForm.addEventListener("submit", async (e) => {
  e.preventDefault();

  if (!program) {
    showStatus("Connect your wallet first.", "error");
    return;
  }

  const number = new BN(document.getElementById("number").value);
  const color = document.getElementById("color").value.trim();
  const hobbiesRaw = document.getElementById("hobbies").value;
  const hobbies = hobbiesRaw
    .split(",")
    .map((h) => h.trim())
    .filter((h) => h.length > 0);

  if (hobbies.length > 5) {
    showStatus("Maximum 5 hobbies allowed.", "error");
    return;
  }

  if (hobbies.some((h) => h.length > 50)) {
    showStatus("Each hobby must be 50 characters or less.", "error");
    return;
  }

  if (color.length > 50) {
    showStatus("Color must be 50 characters or less.", "error");
    return;
  }

  try {
    showStatus("Sending transaction...", "info");

    const userPubkey = provider.wallet.publicKey;
    const [favoritesPda] = PublicKey.findProgramAddressSync(
      [Buffer.from("favorites"), userPubkey.toBuffer()],
      PROGRAM_ID
    );

    const tx = await program.methods
      .setFavorites(number, color, hobbies)
      .accounts({
        user: userPubkey,
        favorites: favoritesPda,
        systemProgram: SystemProgram.programId,
      })
      .rpc();

    showStatus("Favorites saved! TX: " + tx.slice(0, 16) + "...", "success");
    fetchFavorites();
  } catch (err) {
    showStatus("Transaction failed: " + err.message, "error");
  }
});

// --- Fetch Favorites ---
fetchBtn.addEventListener("click", fetchFavorites);

async function fetchFavorites() {
  if (!program) {
    showStatus("Connect your wallet first.", "error");
    return;
  }

  try {
    const userPubkey = provider.wallet.publicKey;
    const [favoritesPda] = PublicKey.findProgramAddressSync(
      [Buffer.from("favorites"), userPubkey.toBuffer()],
      PROGRAM_ID
    );

    const account = await program.account.favorites.fetch(favoritesPda);
    renderFavorites(account);
  } catch (err) {
    if (err.message?.includes("Account does not exist")) {
      favoritesDisplay.innerHTML =
        '<p class="empty-state">No favorites set yet. Use the form to save yours!</p>';
    } else {
      showStatus("Failed to fetch: " + err.message, "error");
    }
  }
}

// --- Render favorites using safe DOM APIs ---
function renderFavorites(account) {
  favoritesDisplay.innerHTML = "";

  // Number
  const numItem = createFavItem("Number", account.number.toString());
  favoritesDisplay.appendChild(numItem);

  // Color
  const colorValue = document.createElement("span");
  colorValue.className = "fav-value";
  const colorName = account.color;
  // Only show a color dot if the value looks like a valid CSS color name or hex
  if (/^[a-zA-Z]+$/.test(colorName) || /^#[0-9a-fA-F]{3,8}$/.test(colorName)) {
    const dot = document.createElement("span");
    dot.className = "color-dot";
    dot.style.backgroundColor = colorName;
    colorValue.appendChild(dot);
  }
  const colorText = document.createTextNode(colorName);
  colorValue.appendChild(colorText);
  const colorItem = createFavItemEl("Color", colorValue);
  favoritesDisplay.appendChild(colorItem);

  // Hobbies
  const hobbiesValue = document.createElement("span");
  hobbiesValue.className = "fav-value";
  account.hobbies.forEach((h) => {
    const tag = document.createElement("span");
    tag.className = "hobby-tag";
    tag.textContent = h;
    hobbiesValue.appendChild(tag);
  });
  const hobbiesItem = createFavItemEl("Hobbies", hobbiesValue);
  favoritesDisplay.appendChild(hobbiesItem);
}

function createFavItem(label, value) {
  const valueEl = document.createElement("span");
  valueEl.className = "fav-value";
  valueEl.textContent = value;
  return createFavItemEl(label, valueEl);
}

function createFavItemEl(label, valueEl) {
  const item = document.createElement("div");
  item.className = "fav-item";
  const labelEl = document.createElement("span");
  labelEl.className = "fav-label";
  labelEl.textContent = label;
  item.appendChild(labelEl);
  item.appendChild(valueEl);
  return item;
}

// --- Status Toast ---
function showStatus(message, type) {
  statusEl.textContent = message;
  statusEl.className = "status " + type;
  statusEl.style.display = "block";

  if (type === "success" || type === "info") {
    setTimeout(() => {
      statusEl.style.display = "none";
    }, 5000);
  }
}
