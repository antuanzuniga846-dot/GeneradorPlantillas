// ==========================================
// CONFIGURACIÓN GLOBAL, SUPABASE & CONSTANTES
// ==========================================

const DEFAULT_SUPABASE_URL = "https://pfjtqmccoznpxzrpbhie.supabase.co";
const DEFAULT_SUPABASE_KEY = "sb_publishable_n4BUvbC65NXm721qJ_4FrA_Idw0yY9s";

const APP_VERSION = "3.7";
const APP_SESSION_START_TS = Date.now();
const STORAGE_KEY_RELOAD_TOKEN = "appLastReloadToken_v1";
let _recargaGlobalEnCurso = false;

// Limpiar parámetro temporal ?_u= de la URL tras una actualización forzada
(function limpiarParametroUpdateURL() {
  try {
    if (window.location && window.location.search && window.location.search.includes("_u=")) {
      const urlObj = new URL(window.location.href);
      urlObj.searchParams.delete("_u");
      const limpia = urlObj.pathname + (urlObj.search ? urlObj.search : "") + (urlObj.hash ? urlObj.hash : "");
      window.history.replaceState(null, "", limpia);
    }
  } catch (e) {}
})();

async function recargarPaginaSinCache(token) {
  if (_recargaGlobalEnCurso) return;
  _recargaGlobalEnCurso = true;
  const tokStr = String(token || Date.now());
  try { localStorage.setItem(STORAGE_KEY_RELOAD_TOKEN, tokStr); } catch (e) {}

  // Pre-cargar HTML, CSS y JS saltando la caché del navegador
  try {
    const recursos = [window.location.pathname || "./"];
    document.querySelectorAll('link[rel="stylesheet"][href], script[src]').forEach(el => {
      const u = el.getAttribute("href") || el.getAttribute("src") || "";
      if (u && !u.startsWith("http") && !u.startsWith("//")) {
        recursos.push(u.split("?")[0]);
      }
    });
    const promesas = [...new Set(recursos)].map(r =>
      fetch(r, { cache: "reload" }).catch(() => {})
    );
    await Promise.race([
      Promise.all(promesas),
      new Promise(res => setTimeout(res, 2200))
    ]);
  } catch (e) {}

  try {
    const urlObj = new URL(window.location.href);
    urlObj.searchParams.set("_u", tokStr);
    window.location.replace(urlObj.toString());
  } catch (e) {
    window.location.reload();
  }
}

function aplicarSenalActualizacionGlobal(token, origen = "realtime") {
  const tokStr = String(token || "").trim();
  if (!tokStr) return;

  let ultimoTokenLocal = "";
  try { ultimoTokenLocal = localStorage.getItem(STORAGE_KEY_RELOAD_TOKEN) || ""; } catch (e) {}

  const tokNum = Number(tokStr);
  const lastNum = Number(ultimoTokenLocal || 0);

  if (ultimoTokenLocal === tokStr || (!isNaN(tokNum) && !isNaN(lastNum) && lastNum > 0 && tokNum <= lastNum)) {
    return;
  }

  // En carga inicial o wakeup: solo recargar si la señal fue emitida DESPUÉS de abrir esta pestaña
  if (origen === "startup") {
    if (!isNaN(tokNum) && tokNum <= APP_SESSION_START_TS) {
      try { localStorage.setItem(STORAGE_KEY_RELOAD_TOKEN, tokStr); } catch (e) {}
      return;
    }
  }

  try { localStorage.setItem(STORAGE_KEY_RELOAD_TOKEN, tokStr); } catch (e) {}

  if (typeof notificar === "function") {
    notificar("info", "🚀 Actualización del Sistema", "El administrador aplicó una actualización. Recargando en 3 segundos...", true);
  }
  setTimeout(() => {
    recargarPaginaSinCache(tokStr);
  }, 2500);
}

async function verificarVersionJsonGitHub() {
  try {
    if (!window.location || !/^https?:$/i.test(window.location.protocol)) return;
    const resp = await fetch(`version.json?t=${Date.now()}`, { cache: "no-store" });
    if (!resp || !resp.ok) return;
    const data = await resp.json();
    const verRemota = String(data?.version || "").trim();
    if (verRemota && verRemota !== APP_VERSION) {
      const yaIntentado = sessionStorage.getItem("appReloadAttemptedVer");
      if (yaIntentado === verRemota) return;
      try { sessionStorage.setItem("appReloadAttemptedVer", verRemota); } catch (e) {}
      if (typeof notificar === "function") {
        notificar("info", "🚀 Nueva Versión Disponible", `Actualizando sistema a v${verRemota} en 3 segundos...`, true);
      }
      setTimeout(() => {
        recargarPaginaSinCache(String(Date.now()));
      }, 2500);
    }
  } catch (e) {}
}

if (typeof window !== "undefined" && /^https?:$/i.test(window.location?.protocol || "")) {
  setTimeout(() => verificarVersionJsonGitHub(), 5000);
  setInterval(() => {
    if (document.visibilityState === "visible") verificarVersionJsonGitHub();
  }, 300000);
}

let supabaseClient = null;

function inicializarSupabase() {
  let url = DEFAULT_SUPABASE_URL;
  let key = DEFAULT_SUPABASE_KEY;
  try {
    const savedUrl = localStorage.getItem("supabaseUrlBuro");
    const savedKey = localStorage.getItem("supabaseKeyBuro");
    if (savedUrl && !savedUrl.includes("upxhiylyiebljnpfgmut") && !savedUrl.includes("bzphaddtpptmbvlyyiap")) {
      url = savedUrl;
      key = savedKey || DEFAULT_SUPABASE_KEY;
    } else {
      url = DEFAULT_SUPABASE_URL;
      key = DEFAULT_SUPABASE_KEY;
      localStorage.removeItem("supabaseUrlBuro");
      localStorage.removeItem("supabaseKeyBuro");
    }
  } catch (e) {
    url = DEFAULT_SUPABASE_URL;
    key = DEFAULT_SUPABASE_KEY;
  }

  // Sanitizar URL eliminando sufijo /rest/v1 o barras finales
  if (url) {
    url = url.trim().replace(/\/rest\/v1\/?$/, "").replace(/\/+$/, "");
  }

  const dot = document.getElementById("dbDot");
  const text = document.getElementById("dbStatusText");

  if (url && key && window.supabase) {
    try {
      supabaseClient = window.supabase.createClient(url, key);
      if (dot) dot.className = "db-dot";
      if (text) text.textContent = "Supabase Conectado";
      suscribirRealtimeSupabase();
      cargarUsuariosDesdeSupabase();
      cargarDatosDesdeSupabase();
      // Historial y su canal Realtime se cargan bajo demanda al abrir la pestaña Historial (ahorra egress)

    } catch (e) {
      console.warn("Supabase init error:", e);
      if (dot) dot.className = "db-dot offline";
      if (text) text.textContent = "Modo Local";
    }
  } else {
    if (dot) dot.className = "db-dot offline";
    if (text) text.textContent = "Modo Local";
  }
}

function abrirModalConfigSupabase() {
  document.getElementById("txtSupabaseUrl").value = localStorage.getItem("supabaseUrlBuro") || "";
  document.getElementById("txtSupabaseKey").value = localStorage.getItem("supabaseKeyBuro") || "";
  document.getElementById("modalConfigSupabase").style.display = "flex";
}

function cerrarModalConfigSupabase() {
  document.getElementById("modalConfigSupabase").style.display = "none";
}

function guardarConfigSupabase() {
  let url = document.getElementById("txtSupabaseUrl").value.trim().replace(/\/rest\/v1\/?$/, "").replace(/\/+$/, "");
  const key = document.getElementById("txtSupabaseKey").value.trim();

  localStorage.setItem("supabaseUrlBuro", url);
  localStorage.setItem("supabaseKeyBuro", key);
  cerrarModalConfigSupabase();
  inicializarSupabase();
  notificar("success", "Configuración Guardada", "Parámetros de Supabase actualizados.");
}

async function probarConexionSupabase() {
  let url = document.getElementById("txtSupabaseUrl").value.trim().replace(/\/rest\/v1\/?$/, "").replace(/\/+$/, "");
  const key = document.getElementById("txtSupabaseKey").value.trim();
  if (!url || !key) {
    notificar("warning", "Faltan Datos", "Ingresa la URL y la Key de Supabase.");
    return;
  }
  try {
    const testClient = window.supabase.createClient(url, key);
    const { data, error } = await testClient.from("usuarios_permisos").select("id").limit(1);
    if (error && error.code !== "PGRST116") {
      notificar("error", "Error Supabase", error.message);
    } else {
      notificar("success", "Conexión Exitosa", "Conectado correctamente a tu base de datos Supabase.");
    }
  } catch (err) {
    notificar("error", "Fallo de Conexión", err.message);
  }
}

// ==========================================
// CONSTANTES DE ALMACENAMIENTO Y USUARIOS
// ==========================================
const STORAGE_KEY_AUTH = "sesionAuthBuro_v5";
const STORAGE_KEY_USERS = "dbUsuariosBuro_v5";
const STORAGE_KEY_SHEET = "registroLimpiezasSheet_v5";
const STORAGE_KEY_USERS_V6 = "dbUsuariosBuro_v6";
const STORAGE_KEY_HISTORIAL_PLANTILLAS = "historialPlantillasBuro_v1";
const STORAGE_KEY_SOPORTE_CONFIG = "configSoporteBuro_v1";
const STORAGE_KEY_CATEGORIAS_CONFIG = "configCategoriasBuro_v1";

// Base de datos de usuarios local inicial / de respaldo (52 usuarios oficiales)
const USUARIOS_INICIALES = [
  // Administradores & Soporte (Editores)
  { usuario: "cristofer.mora", nombre: "Antuan", password: "Juegos+11", rol: "editor", activo: true },
  { usuario: "maria.chavarria", nombre: "María", password: "Juegos+11", rol: "editor", activo: true },
  { usuario: "eliecer.rivera", nombre: "Fabricio", password: "Juegos+11", rol: "editor", activo: true },
  { usuario: "enoc.herrera", nombre: "Enoc", password: "enoc123", rol: "editor", activo: true },
  { usuario: "yulixa.ramirez", nombre: "Yulixa", password: "ramirez123", rol: "editor", activo: true },
  { usuario: "adriel.ariasto", nombre: "Adriel", password: "adriel123", rol: "editor", activo: true },
  { usuario: "ivania.romeroc", nombre: "Ivania Romero", password: "romero123", rol: "editor", activo: true },
  { usuario: "alonso.obando", nombre: "Alonso Obando Abarca", password: "Civic.09", rol: "editor", activo: true },

  // Agentes Solicitantes
  { usuario: "yaslin.carmona", nombre: "Yaslin Carmona", password: "carmona123", rol: "solicitante", activo: true },
  { usuario: "laura.zuñiga", nombre: "Laura Zuñiga", password: "zuñiga123", rol: "solicitante", activo: true },
  { usuario: "olga.rodriguez", nombre: "Olga Rodriguez", password: "rodriguez123", rol: "solicitante", activo: true },
  { usuario: "ruben.pacheco", nombre: "Rubén Pacheco Mendez", password: "pacheco123", rol: "solicitante", activo: true },
  { usuario: "farit.barrientos", nombre: "Farit Barrientos", password: "barrientos123", rol: "solicitante", activo: true },
  { usuario: "anthony.zapata", nombre: "Anthony Zapata", password: "zapata123", rol: "solicitante", activo: true },
  { usuario: "roberto.lopez", nombre: "Roberto Lopez", password: "lopez123", rol: "solicitante", activo: true },
  { usuario: "jorge.leon", nombre: "Jorge Leon", password: "Leon123", rol: "solicitante", activo: true },
  { usuario: "sharon.barquero", nombre: "Sharon Barquero", password: "barquero123", rol: "solicitante", activo: true },
  { usuario: "diana.obando", nombre: "Diana Obando", password: "obando123", rol: "solicitante", activo: true },
  { usuario: "yesenia.benavides", nombre: "Yesenia Benavides", password: "benavides123", rol: "solicitante", activo: true },
  { usuario: "joselyn.hidalgo", nombre: "Joselyn Hidalgo", password: "hidalgo123", rol: "solicitante", activo: true },
  { usuario: "melany.iglesias", nombre: "Melany Iglesias", password: "iglesias123", rol: "solicitante", activo: true },
  { usuario: "jorshan.jimenez", nombre: "Jorshan Jimenez", password: "jimenez123", rol: "solicitante", activo: true },
  { usuario: "genesis.cambronero", nombre: "Genesis Paniagua Cambronero", password: "cambronero123", rol: "solicitante", activo: true },
  { usuario: "carlos.selva", nombre: "Carlos Selva", password: "selva123", rol: "solicitante", activo: true },
  { usuario: "david.cordoba", nombre: "David Cordoba", password: "cordoba123", rol: "solicitante", activo: true },
  { usuario: "nicole.vindas", nombre: "Nicole Valeska Vindas Mayorga", password: "vindas123", rol: "solicitante", activo: true },
  { usuario: "roberto.chacon", nombre: "Roberto Chacon", password: "chacon123", rol: "solicitante", activo: true },
  { usuario: "iker.reyes", nombre: "Iker Reyes Calderon", password: "reyes123", rol: "solicitante", activo: true },
  { usuario: "alonso.marin", nombre: "Alonso Marin", password: "marin123", rol: "solicitante", activo: true },
  { usuario: "fabiana.carrion", nombre: "Fabiana Carrion", password: "carrion123", rol: "solicitante", activo: true },
  { usuario: "michael.barrantes", nombre: "Michael Barrantes", password: "barrantes123", rol: "solicitante", activo: true },
  { usuario: "maria.camacho", nombre: "Maria Camacho", password: "camacho123", rol: "solicitante", activo: true },
  { usuario: "david.retana", nombre: "David Retana", password: "retana123", rol: "solicitante", activo: true },
  { usuario: "isaac.barrera", nombre: "Isaac Barrera", password: "barrera123", rol: "solicitante", activo: true },
  { usuario: "joset.varela", nombre: "Joset Varela", password: "varela123", rol: "solicitante", activo: true },
  { usuario: "luis.marin", nombre: "Luis Marin", password: "marin123", rol: "solicitante", activo: true },
  { usuario: "jonathan.rodriguez", nombre: "Jonathan Rodriguez", password: "rodriguez123", rol: "solicitante", activo: true },
  { usuario: "susan.badilla", nombre: "Susan Badilla", password: "badilla123", rol: "solicitante", activo: true },
  { usuario: "jazmin.jimenez", nombre: "Jazmin Jimenez", password: "jimenez123", rol: "solicitante", activo: true },
  { usuario: "reichel.irigaray", nombre: "Reichel Irigaray Abarca", password: "irigaray123", rol: "solicitante", activo: true },
  { usuario: "kenneth.morera", nombre: "Kenneth Morera", password: "morera123", rol: "solicitante", activo: true },
  { usuario: "joseph.cantillo", nombre: "Joseph Cantillo Barrantes", password: "cantillo123", rol: "solicitante", activo: true },
  { usuario: "andrea.solis", nombre: "Andrea Solis", password: "solis123", rol: "solicitante", activo: true },
  { usuario: "maria.happer", nombre: "María Fernanda Happer Díaz", password: "Happer123", rol: "solicitante", activo: true },
  { usuario: "ninfa.gutierrez", nombre: "Ninfa Gutierrez", password: "Gutierrez123", rol: "solicitante", activo: true },
  { usuario: "amairanny.murillo", nombre: "Amairanny Murillo Hernandez", password: "murillo123", rol: "solicitante", activo: true },
  { usuario: "diana.jimenez", nombre: "Diana Jimenez Fernandez", password: "jimenez123", rol: "solicitante", activo: true },
  { usuario: "harold.obando", nombre: "Harold Obando", password: "obando123", rol: "solicitante", activo: true },
  { usuario: "rene.miranda", nombre: "Rene Miranda", password: "miranda123", rol: "solicitante", activo: true },
  { usuario: "naomy.castellon", nombre: "Naomy Castellón", password: "Castellon123", rol: "solicitante", activo: true },
  { usuario: "karina.mora", nombre: "Karina Mora", password: "mora123", rol: "solicitante", activo: true },
  { usuario: "sara.blandon", nombre: "Sara Blandon", password: "blandon", rol: "solicitante", activo: true }
];

// ==========================================
// DROPDOWNS: SOPORTE (DINÁMICO), CATEGORÍA Y MOTIVO
// ==========================================
const SOPORTE_DEFAULT = [
  { nombre: "María", color: "#f8bbd0" },
  { nombre: "Fabricio", color: "#9ccc65" },
  { nombre: "Yulixa", color: "#ce93d8" },
  { nombre: "Enoc", color: "#fbc02d" },
  { nombre: "Antuan", color: "#e91e63" }
];

const PALETA_COLORES_SOPORTE = [
  { nombre: "Rosa pastel", hex: "#f8bbd0" },
  { nombre: "Verde pastel", hex: "#9ccc65" },
  { nombre: "Morado claro", hex: "#ce93d8" },
  { nombre: "Amarillo", hex: "#fbc02d" },
  { nombre: "Magenta", hex: "#e91e63" },
  { nombre: "Azul cielo", hex: "#64b5f6" },
  { nombre: "Turquesa", hex: "#4db6ac" },
  { nombre: "Naranja pastel", hex: "#ffb74d" },
  { nombre: "Lila suave", hex: "#b39ddb" },
  { nombre: "Coral", hex: "#ff8a65" },
  { nombre: "Rojo suave", hex: "#e57373" },
  { nombre: "Gris azulado", hex: "#90a4ae" }
];

let listaSoporteConfig = (() => {
  try {
    const raw = localStorage.getItem(STORAGE_KEY_SOPORTE_CONFIG);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed) && parsed.length > 0) {
        const limpios = parsed
          .filter(x => x && typeof x.nombre === "string" && x.nombre.trim())
          .map(x => ({
            nombre: x.nombre.trim(),
            color: /^#[0-9a-fA-F]{6}$/.test(String(x.color || "").trim()) ? x.color.trim() : "#90a4ae"
          }));
        if (limpios.length > 0) return limpios;
      }
    }
  } catch (e) {}
  return SOPORTE_DEFAULT.map(x => ({ ...x }));
})();

function generarSlugClaseSoporte(nombre) {
  const slug = String(nombre || "")
    .trim()
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
  return slug ? `pill-soporte-${slug}` : "pill-soporte-empty";
}

const OPCIONES_SOPORTE = [];

function obtenerColorSoporte(val) {
  const v = String(val || "").trim().toLowerCase();
  if (!v) return "";
  const esMariaAlias = (v === "maría" || v === "maria" || v === "adriel");
  const encontrado = listaSoporteConfig.find(s => {
    const n = s.nombre.trim().toLowerCase();
    return n === v || (esMariaAlias && (n === "maría" || n === "maria"));
  });
  if (encontrado) return encontrado.color;
  const def = SOPORTE_DEFAULT.find(s => {
    const n = s.nombre.trim().toLowerCase();
    return n === v || (esMariaAlias && (n === "maría" || n === "maria"));
  });
  return def ? def.color : "";
}

function obtenerEstiloInlineSoporte(val) {
  const color = obtenerColorSoporte(val);
  if (!color) return "";
  return `background: ${color} !important; background-color: ${color} !important; color: #ffffff !important; text-shadow: 0 1px 3px rgba(0, 0, 0, 0.95), 0 0 2px #000 !important; border-color: transparent !important;`;
}

function reconstruirOpcionesSoporte() {
  OPCIONES_SOPORTE.length = 0;
  OPCIONES_SOPORTE.push({ valor: "", texto: "", clase: "pill-soporte-empty" });
  listaSoporteConfig.forEach(s => {
    OPCIONES_SOPORTE.push({
      valor: s.nombre,
      texto: s.nombre,
      clase: generarSlugClaseSoporte(s.nombre),
      color: s.color
    });
  });

  if (typeof document !== "undefined" && document.head) {
    let styleEl = document.getElementById("dynamicSoporteStyles");
    if (!styleEl) {
      styleEl = document.createElement("style");
      styleEl.id = "dynamicSoporteStyles";
      document.head.appendChild(styleEl);
    }
    const itemsCss = [];
    const generarRegla = (clase, color) => `
      .${clase},
      .sheet-pill-btn.${clase},
      button.sheet-pill-btn.${clase},
      .sheet-dropdown-item.${clase},
      .sheet-select option.${clase} {
        background: ${color} !important;
        background-color: ${color} !important;
        color: #ffffff !important;
        font-weight: bold !important;
        border-color: transparent !important;
        text-shadow: 0 1px 3px rgba(0, 0, 0, 0.95), 0 0 2px #000 !important;
      }`;

    listaSoporteConfig.forEach(s => {
      itemsCss.push(generarRegla(generarSlugClaseSoporte(s.nombre), s.color));
    });
    const mariaColor = obtenerColorSoporte("María") || "#f8bbd0";
    itemsCss.push(generarRegla("pill-soporte-adriel", mariaColor));
    styleEl.textContent = itemsCss.join("\n");
  }
}

function aplicarConfigSoporteRemota(jsonStr) {
  try {
    const parsed = typeof jsonStr === "string" ? JSON.parse(jsonStr) : jsonStr;
    if (!Array.isArray(parsed) || parsed.length === 0) return false;
    const limpios = parsed
      .filter(x => x && typeof x.nombre === "string" && x.nombre.trim())
      .map(x => ({
        nombre: x.nombre.trim(),
        color: /^#[0-9a-fA-F]{6}$/.test(String(x.color || "").trim()) ? x.color.trim() : "#90a4ae"
      }));
    if (limpios.length === 0) return false;

    const prevJson = JSON.stringify(listaSoporteConfig);
    const nextJson = JSON.stringify(limpios);
    if (prevJson === nextJson) return false;

    listaSoporteConfig = limpios;
    try { localStorage.setItem(STORAGE_KEY_SOPORTE_CONFIG, nextJson); } catch (e) {}
    reconstruirOpcionesSoporte();

    if (typeof renderizarTablaSheet === "function") renderizarTablaSheet(false);
    if (typeof vistaActual !== "undefined" && vistaActual === "estadisticas" && typeof actualizarEstadisticasYTablaDinamica === "function") {
      actualizarEstadisticasYTablaDinamica();
    }
    return true;
  } catch (e) {
    console.warn("Error aplicando configuración remota de Soporte:", e);
    return false;
  }
}

reconstruirOpcionesSoporte();

const CATEGORIAS_DEFAULT = [
  { valor: "No procede", texto: "No procede", color: "#990000", claseLegacy: "pill-cat-noprocede" },
  { valor: "Repetida", texto: "Repetida", color: "#81c784", claseLegacy: "pill-cat-repetida" },
  { valor: "Control de altas", texto: "Control de altas", color: "#64b5f6", claseLegacy: "pill-cat-controlaltas" },
  { valor: "Reversión", texto: "Reversión", color: "#ffab91", claseLegacy: "pill-cat-reversion" },
  { valor: "SP", texto: "SP", color: "#ffd600", claseLegacy: "pill-cat-sp" },
  { valor: "Limpiezas no funcionan", texto: "Limpiezas no funcionan", color: "#fbc02d", claseLegacy: "pill-cat-nofuncionan" },
  { valor: "Masiva (Verde)", texto: "Masiva", color: "#99cc33", claseLegacy: "pill-cat-masiva1" },
  { valor: "Masiva (Amarilla)", texto: "Masiva", color: "#ffbb00", claseLegacy: "pill-cat-masiva2" },
  { valor: "Masiva (Azul)", texto: "Masiva", color: "#0055ff", claseLegacy: "pill-cat-masiva3" },
  { valor: "Masiva (Magenta)", texto: "Masiva", color: "#ff0066", claseLegacy: "pill-cat-masiva4" }
];

const PALETA_COLORES_CATEGORIA = [
  { nombre: "Rojo No procede", hex: "#990000" },
  { nombre: "Verde Repetida", hex: "#81c784" },
  { nombre: "Azul Control altas", hex: "#64b5f6" },
  { nombre: "Salmón Reversión", hex: "#ffab91" },
  { nombre: "Amarillo SP", hex: "#ffd600" },
  { nombre: "Ámbar", hex: "#fbc02d" },
  { nombre: "Verde Masiva", hex: "#99cc33" },
  { nombre: "Naranja Masiva", hex: "#ffbb00" },
  { nombre: "Azul Masiva", hex: "#0055ff" },
  { nombre: "Magenta Masiva", hex: "#ff0066" },
  { nombre: "Morado Claro", hex: "#ce93d8" },
  { nombre: "Turquesa", hex: "#4db6ac" },
  { nombre: "Morado Intenso", hex: "#ab47bc" },
  { nombre: "Gris Azulado", hex: "#90a4ae" }
];

let listaCategoriasConfig = (() => {
  try {
    const raw = localStorage.getItem(STORAGE_KEY_CATEGORIAS_CONFIG);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed) && parsed.length > 0) {
        const limpias = parsed
          .filter(x => x && typeof x.valor === "string" && x.valor.trim())
          .map(x => ({
            valor: x.valor.trim(),
            texto: (typeof x.texto === "string" && x.texto.trim()) ? x.texto.trim() : x.valor.trim(),
            color: /^#[0-9a-fA-F]{6}$/.test(String(x.color || "").trim()) ? x.color.trim() : "#90a4ae"
          }));
        if (limpias.length > 0) return limpias;
      }
    }
  } catch (e) {}
  return CATEGORIAS_DEFAULT.map(x => ({ valor: x.valor, texto: x.texto, color: x.color }));
})();

function generarSlugClaseCategoria(valor) {
  const def = CATEGORIAS_DEFAULT.find(d => d.valor.toLowerCase() === String(valor || "").trim().toLowerCase());
  if (def && def.claseLegacy) return def.claseLegacy;
  const slug = String(valor || "")
    .trim()
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
  return slug ? `pill-cat-custom-${slug}` : "pill-cat-empty";
}

const OPCIONES_CATEGORIA = [];

function obtenerColorCategoria(val) {
  const v = String(val || "").trim().toLowerCase();
  if (!v) return "";
  const encontrado = listaCategoriasConfig.find(c => c.valor.trim().toLowerCase() === v);
  if (encontrado) return encontrado.color;
  const def = CATEGORIAS_DEFAULT.find(c => c.valor.trim().toLowerCase() === v);
  return def ? def.color : "";
}

function obtenerEstiloInlineCategoria(val) {
  const color = obtenerColorCategoria(val);
  if (!color) return "";
  return `background: ${color} !important; background-color: ${color} !important; color: #ffffff !important; font-weight: bold !important; text-shadow: 0 1px 3px rgba(0, 0, 0, 0.95), 0 0 2px #000 !important; border-color: transparent !important;`;
}

function reconstruirOpcionesCategoria() {
  OPCIONES_CATEGORIA.length = 0;
  OPCIONES_CATEGORIA.push({ valor: "", texto: "", clase: "pill-cat-empty" });
  listaCategoriasConfig.forEach(c => {
    OPCIONES_CATEGORIA.push({
      valor: c.valor,
      texto: c.texto || c.valor,
      clase: generarSlugClaseCategoria(c.valor),
      color: c.color
    });
  });

  if (typeof document !== "undefined" && document.head) {
    let styleEl = document.getElementById("dynamicCategoriasStyles");
    if (!styleEl) {
      styleEl = document.createElement("style");
      styleEl.id = "dynamicCategoriasStyles";
      document.head.appendChild(styleEl);
    }
    const itemsCss = listaCategoriasConfig.map(c => {
      const clase = generarSlugClaseCategoria(c.valor);
      return `
        .${clase},
        .sheet-pill-btn.${clase},
        button.sheet-pill-btn.${clase},
        .sheet-dropdown-item.${clase},
        .sheet-select option.${clase} {
          background: ${c.color} !important;
          background-color: ${c.color} !important;
          color: #ffffff !important;
          font-weight: bold !important;
          border-color: transparent !important;
          text-shadow: 0 1px 3px rgba(0, 0, 0, 0.95), 0 0 2px #000 !important;
        }`;
    });
    styleEl.textContent = itemsCss.join("\n");
  }
}

function aplicarConfigCategoriasRemota(jsonStr) {
  try {
    const parsed = typeof jsonStr === "string" ? JSON.parse(jsonStr) : jsonStr;
    if (!Array.isArray(parsed) || parsed.length === 0) return false;
    const limpias = parsed
      .filter(x => x && typeof x.valor === "string" && x.valor.trim())
      .map(x => ({
        valor: x.valor.trim(),
        texto: (typeof x.texto === "string" && x.texto.trim()) ? x.texto.trim() : x.valor.trim(),
        color: /^#[0-9a-fA-F]{6}$/.test(String(x.color || "").trim()) ? x.color.trim() : "#90a4ae"
      }));
    if (limpias.length === 0) return false;

    const prevJson = JSON.stringify(listaCategoriasConfig);
    const nextJson = JSON.stringify(limpias);
    if (prevJson === nextJson) return false;

    listaCategoriasConfig = limpias;
    try { localStorage.setItem(STORAGE_KEY_CATEGORIAS_CONFIG, nextJson); } catch (e) {}
    reconstruirOpcionesCategoria();

    if (typeof renderizarTablaSheet === "function") renderizarTablaSheet(false);
    if (typeof vistaActual !== "undefined" && vistaActual === "estadisticas" && typeof actualizarEstadisticasYTablaDinamica === "function") {
      actualizarEstadisticasYTablaDinamica();
    }
    return true;
  } catch (e) {
    console.warn("Error aplicando configuración remota de Categorías:", e);
    return false;
  }
}

reconstruirOpcionesCategoria();

const OPCIONES_MOTIVO = [
  { valor: "", texto: "", clase: "pill-mot-empty" },
  { valor: "WF+ Facturas", texto: "WF+ Facturas", clase: "pill-mot-wf-facturas" },
  { valor: "Facturas supera 63000", texto: "Facturas supera 63000", clase: "pill-mot-facturas-supera-63000" },
  { valor: "Facturas menos de un año", texto: "Facturas menos de un año", clase: "pill-mot-facturas-menos-ano" },
  { valor: "Cero pagos Supera 63000", texto: "Cero pagos Supera 63000", clase: "pill-mot-cero-supera-63000" },
  { valor: "Cero pagos + Facturas", texto: "Cero pagos + Facturas", clase: "pill-mot-cero-facturas" },
  { valor: "Incubadora", texto: "Incubadora", clase: "pill-mot-incubadora" },
  { valor: "Financiamiento + Facturas", texto: "Financiamiento + Facturas", clase: "pill-mot-financiamiento-facturas" },
  { valor: "Factura menores 2750", texto: "Factura menores 2750", clase: "pill-mot-factura-menores-2750" },
  { valor: "Servicio Suspendido", texto: "Servicio Suspendido", clase: "pill-mot-servicio-suspendido" },
  { valor: "Servicio Activo", texto: "Servicio Activo", clase: "pill-mot-servicio-activo" },
  { valor: "WF supera 63000", texto: "WF supera 63000", clase: "pill-mot-wf-supera-63000" }
];

function obtenerClaseSoporte(val) {
  const v = (val || "").trim().toLowerCase();
  if (!v) return "pill-soporte-empty";
  if (v === "maría" || v === "maria" || v === "adriel") return "pill-soporte-maria";
  const m = OPCIONES_SOPORTE.find(o => o.valor.toLowerCase() === v);
  if (m) return m.clase;
  return generarSlugClaseSoporte(val);
}

function obtenerClaseCategoria(val) {
  const v = String(val || "").trim();
  if (!v) return "pill-cat-empty";
  const m = OPCIONES_CATEGORIA.find(o => o.valor.toLowerCase() === v.toLowerCase());
  if (m) return m.clase;
  return generarSlugClaseCategoria(v);
}

function obtenerClaseMotivo(val) {
  const m = OPCIONES_MOTIVO.find(o => o.valor === val);
  return m ? m.clase : "pill-mot-empty";
}

// ==========================================
// UTILIDADES: FECHAS, TEXTOS Y NOMBRES
// ==========================================
function pad2(n) {
  return String(n).padStart(2, '0');
}

function formatearFechaHoraEstandar(dateObj = new Date()) {
  const d = (dateObj instanceof Date && !isNaN(dateObj.getTime())) ? dateObj : new Date(dateObj);
  if (isNaN(d.getTime())) return "";
  const dia = pad2(d.getDate());
  const mes = pad2(d.getMonth() + 1);
  const anio = d.getFullYear();
  const hora = pad2(d.getHours());
  const min = pad2(d.getMinutes());
  const seg = pad2(d.getSeconds());
  return `${dia}/${mes}/${anio} ${hora}:${min}:${seg}`;
}

function normalizarFechaMarcaTemporal(str) {
  if (!str) return "-";
  const s = String(str).trim();
  if (!s || s === "-") return "-";

  // Si es formato ISO como "2026-10-01T08:30:00Z"
  if (s.includes("T") && s.includes("-")) {
    const d = new Date(s);
    if (!isNaN(d.getTime())) return formatearFechaHoraEstandar(d);
  }

  const partes = s.split(" ");
  const fechaParte = partes[0];
  const horaParte = partes.slice(1).join(" ");

  if (fechaParte && fechaParte.includes("/")) {
    const segs = fechaParte.split("/");
    if (segs.length === 3) {
      let p1 = parseInt(segs[0], 10);
      let p2 = parseInt(segs[1], 10);
      let anio = parseInt(segs[2], 10);

      let dia = p1;
      let mes = p2;
      // Si el segundo número es > 12 y el primero <= 12, el formato era US MM/DD/YYYY
      if (p2 > 12 && p1 <= 12) {
        dia = p2;
        mes = p1;
      }

      const diaStr = pad2(dia);
      const mesStr = pad2(mes);
      const anioStr = String(anio);

      return horaParte ? `${diaStr}/${mesStr}/${anioStr} ${horaParte}` : `${diaStr}/${mesStr}/${anioStr}`;
    }
  } else if (fechaParte && fechaParte.includes("-")) {
    const segs = fechaParte.split("-");
    if (segs.length === 3 && segs[0].length === 4) {
      return `${pad2(segs[2])}/${pad2(segs[1])}/${segs[0]}${horaParte ? ' ' + horaParte : ''}`;
    }
  }

  return s;
}

function normalizarNombreEnProceso(nombre) {
  if (!nombre) return "";
  const n = String(nombre).trim();
  const lower = n.toLowerCase();
  if (lower.includes("maria") || lower.includes("chavarria") || lower === "adriel") {
    return "María";
  }
  return n;
}

function normalizarStr(txt) {
  return (txt || '').trim().toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
}
