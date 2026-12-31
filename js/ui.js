// ==========================================
// MÓDULO DE INTERFAZ DE USUARIO, CALCULADORA Y TEMA
// ==========================================

let vistaActual = "generador";

function cambiarVista(vista) {
  vistaActual = vista;
  const vGenerador = document.getElementById("vistaGenerador");
  const vHoja = document.getElementById("vistaHoja");
  const vEstadisticas = document.getElementById("vistaEstadisticas");
  const vHistorial = document.getElementById("vistaHistorial");

  // Botones del sidebar
  const navGen = document.getElementById("navItemGenerador");
  const navHoj = document.getElementById("navItemHoja");
  const navEst = document.getElementById("navItemEstadisticas");
  const navHist = document.getElementById("navItemHistorial");

  // Botones tradicionales (compatibilidad)
  const btnGen = document.getElementById("tabBtnGenerador");
  const btnHoj = document.getElementById("tabBtnHoja");
  const btnEst = document.getElementById("tabBtnEstadisticas");

  // Título y subtítulo superior
  const topTitle = document.getElementById("topbarViewTitle");
  const topSubtitle = document.getElementById("topbarViewSubtitle");

  if (vista === "generador") {
    if (vGenerador) vGenerador.style.display = "block";
    if (vHoja) vHoja.style.display = "none";
    if (vEstadisticas) vEstadisticas.style.display = "none";
    if (vHistorial) vHistorial.style.display = "none";
    if (navGen) navGen.classList.add("active");
    if (navHoj) navHoj.classList.remove("active");
    if (navEst) navEst.classList.remove("active");
    if (navHist) navHist.classList.remove("active");
    if (btnGen) btnGen.classList.add("active");
    if (btnHoj) btnHoj.classList.remove("active");
    if (btnEst) btnEst.classList.remove("active");
    if (topTitle) topTitle.textContent = "Generador de Plantillas";
    if (topSubtitle) topSubtitle.textContent = "Genera y copia formatos de trámite para gestiones BURO";
  } else if (vista === "hoja") {
    if (vGenerador) vGenerador.style.display = "none";
    if (vHoja) vHoja.style.display = "block";
    if (vEstadisticas) vEstadisticas.style.display = "none";
    if (vHistorial) vHistorial.style.display = "none";
    if (navGen) navGen.classList.remove("active");
    if (navHoj) navHoj.classList.add("active");
    if (navEst) navEst.classList.remove("active");
    if (navHist) navHist.classList.remove("active");
    if (btnGen) btnGen.classList.remove("active");
    if (btnHoj) btnHoj.classList.add("active");
    if (btnEst) btnEst.classList.remove("active");
    if (topTitle) topTitle.textContent = "Hoja de Control de Limpiezas";
    if (topSubtitle) topSubtitle.textContent = "Registro y sincronización en tiempo real de trámites y gestiones";
    renderizarTablaSheet();
  } else if (vista === "estadisticas") {
    if (vGenerador) vGenerador.style.display = "none";
    if (vHoja) vHoja.style.display = "none";
    if (vEstadisticas) vEstadisticas.style.display = "block";
    if (vHistorial) vHistorial.style.display = "none";
    if (navGen) navGen.classList.remove("active");
    if (navHoj) navHoj.classList.remove("active");
    if (navEst) navEst.classList.add("active");
    if (navHist) navHist.classList.remove("active");
    if (btnGen) btnGen.classList.remove("active");
    if (btnHoj) btnHoj.classList.remove("active");
    if (btnEst) btnEst.classList.add("active");
    if (topTitle) topTitle.textContent = "Métricas & Tabla Dinámica";
    if (topSubtitle) topSubtitle.textContent = "Análisis de rendimiento, distribución de soporte y KPIs";
    if (!window._statsInicializado) {
      window._statsInicializado = true;
      const btnMes = document.getElementById("btnStatsMes");
      if (typeof setRangoRapidoStats === "function" && btnMes) {
        setRangoRapidoStats("mes", btnMes);
        return;
      }
    }
    actualizarEstadisticasYTablaDinamica();
  } else if (vista === "historial") {
    if (vGenerador) vGenerador.style.display = "none";
    if (vHoja) vHoja.style.display = "none";
    if (vEstadisticas) vEstadisticas.style.display = "none";
    if (vHistorial) vHistorial.style.display = "block";
    if (navGen) navGen.classList.remove("active");
    if (navHoj) navHoj.classList.remove("active");
    if (navEst) navEst.classList.remove("active");
    if (navHist) navHist.classList.add("active");
    if (btnGen) btnGen.classList.remove("active");
    if (btnHoj) btnHoj.classList.remove("active");
    if (btnEst) btnEst.classList.remove("active");
    if (topTitle) topTitle.textContent = "Historial de Plantillas";
    if (topSubtitle) topSubtitle.textContent = "Auditoría y registro independiente de trámites (Visto Bueno, No Procede, Rechazos, REC, NC)";
    if (typeof renderizarTablaHistorial === "function") renderizarTablaHistorial();
    if (typeof suscribirRealtimeHistorial === "function") suscribirRealtimeHistorial();
    if (typeof cargarHistorialSupabase === "function") cargarHistorialSupabase(true, false);
    if (typeof inicializarScrollHistorial === "function") inicializarScrollHistorial();
  }
}

// ==========================================
// CONTROL DEL SIDEBAR RETRAÍBLE & RELOJ
// ==========================================
function toggleSidebar() {
  const sidebar = document.getElementById("appSidebar");
  if (!sidebar) return;
  const isCollapsed = sidebar.classList.toggle("collapsed");
  try {
    localStorage.setItem("sidebarCollapsedBuro", isCollapsed ? "true" : "false");
  } catch (e) {}
}

function inicializarSidebar() {
  const collapsed = localStorage.getItem("sidebarCollapsedBuro") === "true";
  const sidebar = document.getElementById("appSidebar");
  if (sidebar && collapsed) {
    sidebar.classList.add("collapsed");
  }
}

function iniciarRelojTopbar() {
  function actualizar() {
    const ahora = new Date();
    const elFecha = document.getElementById("topbarFecha");
    const elHora = document.getElementById("topbarHora");
    if (elFecha) {
      const dia = String(ahora.getDate()).padStart(2, '0');
      const mes = String(ahora.getMonth() + 1).padStart(2, '0');
      const anio = ahora.getFullYear();
      elFecha.textContent = `Fecha: ${dia}/${mes}/${anio}`;
    }
    if (elHora) {
      let horas = ahora.getHours();
      const ampm = horas >= 12 ? 'p.m.' : 'a.m.';
      horas = horas % 12;
      horas = horas ? horas : 12;
      const minutos = String(ahora.getMinutes()).padStart(2, '0');
      elHora.textContent = `Hora: ${horas}:${minutos} ${ampm}`;
    }
  }
  actualizar();
  setInterval(actualizar, 10000);
}

// ==========================================
// CALCULADORA
// ==========================================
let calcInput = "";

function appendCalc(value) {
  calcInput += value;
  const disp = document.getElementById("calcDisplay");
  if (disp) disp.value = calcInput;
}

function evaluarExpresion(expr) {
  const limpia = expr.replace(/\s+/g, "");
  const tokens = limpia.match(/\d+\.?\d*|\.\d+|\*\*|[-+*/()]/g);
  if (!tokens || tokens.join("") !== limpia) throw new Error("Expresión inválida");
  let i = 0;
  const suma = () => {
    let v = producto();
    while (tokens[i] === "+" || tokens[i] === "-") {
      const op = tokens[i++];
      const r = producto();
      v = op === "+" ? v + r : v - r;
    }
    return v;
  };
  const producto = () => {
    let v = potencia();
    while (tokens[i] === "*" || tokens[i] === "/") {
      const op = tokens[i++];
      const r = potencia();
      v = op === "*" ? v * r : v / r;
    }
    return v;
  };
  const potencia = () => {
    const base = unario();
    if (tokens[i] === "**") { i++; return Math.pow(base, potencia()); }
    return base;
  };
  const unario = () => {
    const t = tokens[i++];
    if (t === "-") return -unario();
    if (t === "+") return unario();
    if (t === "(") {
      const v = suma();
      if (tokens[i++] !== ")") throw new Error("Falta )");
      return v;
    }
    if (t === undefined || !/^[\d.]/.test(t)) throw new Error("Expresión inválida");
    return parseFloat(t);
  };
  const resultado = suma();
  if (i !== tokens.length) throw new Error("Expresión inválida");
  return resultado;
}

function calculate() {
  try {
    const sanitizedInput = calcInput.replace(/\./g, '').replace(/,/g, '.');
    const result = evaluarExpresion(sanitizedInput);
    const formattedResult = result.toLocaleString('en-US', { minimumFractionDigits: 2 });
    calcInput = formattedResult;
    const disp = document.getElementById("calcDisplay");
    if (disp) disp.value = calcInput;
  } catch (e) {
    const disp = document.getElementById("calcDisplay");
    if (disp) disp.value = "Error";
    calcInput = "";
  }
}

function clearCalc() {
  calcInput = "";
  const disp = document.getElementById("calcDisplay");
  if (disp) disp.value = "";
}

function backspaceCalc() {
  calcInput = calcInput.slice(0, -1);
  const disp = document.getElementById("calcDisplay");
  if (disp) disp.value = calcInput;
}

function toggleCalculadora() {
  const calc = document.querySelector(".calculadora");
  if (calc) calc.classList.toggle("oculta");
}

// ==========================================
// TEMA & CONTRASTE
// ==========================================
function hexARgb(hex) {
  let c = (hex || "").replace('#', '').trim();
  if (c.length === 3) c = c.split('').map(ch => ch + ch).join('');
  const num = parseInt(c, 16) || 0;
  return { r: (num >> 16) & 255, g: (num >> 8) & 255, b: num & 255 };
}

function luminanciaRelativa({ r, g, b }) {
  const srgb = [r, g, b].map(v => {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * srgb[0] + 0.7152 * srgb[1] + 0.0722 * srgb[2];
}

function relacionContraste(hexA, hexB) {
  const lA = luminanciaRelativa(hexARgb(hexA)), lB = luminanciaRelativa(hexARgb(hexB));
  const claro = Math.max(lA, lB), oscuro = Math.min(lA, lB);
  return (claro + 0.05) / (oscuro + 0.05);
}

function mezclarHex(hexA, hexB, peso) {
  const a = hexARgb(hexA), b = hexARgb(hexB);
  const comp = (x, y) => Math.round(x + (y - x) * peso);
  return '#' + [comp(a.r, b.r), comp(a.g, b.g), comp(a.b, b.b)].map(v => v.toString(16).padStart(2, '0')).join('');
}

function colorSobreAcento(hex) { 
  return luminanciaRelativa(hexARgb(hex)) > 0.45 ? '#1a1a1a' : '#ffffff'; 
}

function colorAcentoLegible(hex, fondoHex, contrasteMinimo) {
  const minimo = contrasteMinimo || 4.5;
  if (relacionContraste(hex, fondoHex) >= minimo) return hex;
  const fondoClaro = luminanciaRelativa(hexARgb(fondoHex)) > 0.5;
  const mezclaCon = fondoClaro ? '#000000' : '#ffffff';
  let resultado = hex;
  for (let peso = 0.1; peso <= 1; peso += 0.1) {
    resultado = mezclarHex(hex, mezclaCon, peso);
    if (relacionContraste(resultado, fondoHex) >= minimo) break;
  }
  return resultado;
}

function actualizarColoresDerivados() {
  const raiz = document.documentElement;
  const modo = raiz.getAttribute("data-theme") || "dark";
  const accent = (raiz.style.getPropertyValue('--accent') || '#0078d7').trim();
  
  // Extraer componentes R, G, B del color seleccionado en la paleta
  const rgb = hexARgb(accent);
  const rgbStr = `${rgb.r}, ${rgb.g}, ${rgb.b}`;
  raiz.style.setProperty('--accent-rgb', rgbStr);
  
  // Opacidades exactas de la referencia (Generador NC):
  // --card: 0.18, --card2: 0.26, --stroke: 0.35, --card-glow: 0.20
  const opacidadGuardada = localStorage.getItem("inputOpacityBuro");
  let mult = 1.0;
  if (opacidadGuardada !== null && opacidadGuardada !== undefined && opacidadGuardada !== "") {
    const val = parseFloat(opacidadGuardada);
    if (!isNaN(val) && val > 0) {
      mult = val / 50; // a 50% slider => factor 1.0 (exacto 0.18), a 100% => 0.36
    }
  }

  const alphaCard = (0.18 * mult).toFixed(2);
  const alphaCard2 = (0.26 * mult).toFixed(2);
  const alphaStroke = Math.min(0.70, (0.35 * mult)).toFixed(2);
  const alphaGlow = Math.min(0.50, (0.20 * mult)).toFixed(2);

  raiz.style.setProperty('--card', `rgba(${rgbStr}, ${alphaCard})`);
  raiz.style.setProperty('--card-bg', `rgba(${rgbStr}, ${alphaCard})`);
  raiz.style.setProperty('--card2', `rgba(${rgbStr}, ${alphaCard2})`);
  raiz.style.setProperty('--card2-bg', `rgba(${rgbStr}, ${alphaCard2})`);
  raiz.style.setProperty('--stroke', `rgba(${rgbStr}, ${alphaStroke})`);
  raiz.style.setProperty('--card-border', `rgba(${rgbStr}, ${alphaStroke})`);
  raiz.style.setProperty('--card-glow', `rgba(${rgbStr}, ${alphaGlow})`);
  raiz.style.setProperty('--input-bg', `rgba(${rgbStr}, ${alphaCard2})`);
  raiz.style.setProperty('--input-border', `rgba(${rgbStr}, ${alphaStroke})`);
  raiz.style.setProperty('--navbar-bg', `rgba(${rgbStr}, ${alphaCard})`);
  raiz.style.setProperty('--calc-btn-bg', `rgba(${rgbStr}, ${alphaCard})`);
  raiz.style.setProperty('--calc-display-bg', `rgba(${rgbStr}, ${alphaCard2})`);
  
  // Texto de contraste sobre botones/acento según el tema:
  // Modo oscuro => texto blanco (#ffffff)
  // Modo claro => texto negro/oscuro (#0f172a)
  const onColor = (modo === "light") ? "#0f172a" : "#ffffff";
  raiz.style.setProperty('--accent-oncolor', onColor);
  
  const fondoHex = (modo === "light") ? "#f1f5f9" : "#181824";
  raiz.style.setProperty('--accent-text', colorAcentoLegible(accent, fondoHex, 4.5));
  
  // Encabezados dinámicos con degradado y profundidad
  const darkerAccent = mezclarHex(accent, '#000000', 0.22);
  const midDarkAccent = mezclarHex(accent, '#000000', 0.14);
  raiz.style.setProperty('--accent-header', `linear-gradient(135deg, ${accent}, ${darkerAccent})`);
  raiz.style.setProperty('--accent-th', midDarkAccent);
}

function toggleThemePanel(e) {
  if (e && e.stopPropagation) e.stopPropagation();
  const panel = document.getElementById("themePanel");
  if (!panel) return;
  const sidebar = document.getElementById("appSidebar");
  const isCollapsed = sidebar && sidebar.classList.contains("collapsed");
  panel.style.left = isCollapsed ? "76px" : "240px";
  panel.style.display = (panel.style.display === "block") ? "none" : "block";
}

function cerrarThemePanel() {
  const panel = document.getElementById("themePanel");
  if (panel) panel.style.display = "none";
}

function setModoTema(modo) {
  document.documentElement.setAttribute("data-theme", modo);
  localStorage.setItem("temaModoBuro", modo);
  const radioClaro = document.getElementById("temaClaro");
  const radioOscuro = document.getElementById("temaOscuro");
  if (modo === "light") {
    if (radioClaro) radioClaro.checked = true;
    if (radioOscuro) radioOscuro.checked = false;
  } else {
    if (radioOscuro) radioOscuro.checked = true;
    if (radioClaro) radioClaro.checked = false;
  }
  actualizarColoresDerivados();
}

let _accentPendiente = null, _accentRaf = 0, _accentGuardar = 0;

function aplicarAccent(hex) {
  _accentPendiente = hex;
  if (!_accentRaf) {
    _accentRaf = requestAnimationFrame(() => {
      _accentRaf = 0;
      document.documentElement.style.setProperty("--accent", _accentPendiente);
      actualizarColoresDerivados();
    });
  }
  clearTimeout(_accentGuardar);
  _accentGuardar = setTimeout(() => {
    try { localStorage.setItem("temaAccentBuro", _accentPendiente); } catch (e) {}
  }, 300);
}

function setAccentColor(hex) {
  const campoHex = document.getElementById("colorHex");
  if (campoHex) campoHex.value = hex.toUpperCase();
  aplicarAccent(hex);
}

function setAccentColorFromHex(hex) {
  let valor = (hex || "").trim();
  if (valor && valor[0] !== "#") valor = "#" + valor;
  if (/^#([0-9A-Fa-f]{3}|[0-9A-Fa-f]{6})$/.test(valor)) {
    const selector = document.getElementById("colorPicker");
    if (selector) selector.value = valor.length === 4 ? "#" + [...valor.slice(1)].map(c => c + c).join("") : valor;
    aplicarAccent(valor);
  }
}

// ==========================================
// AJUSTE DE TRANSPARENCIA & FONDO PERSONALIZADO
// ==========================================
function ajustarOpacidadCampos(valor) {
  const opacidadDecimal = (parseInt(valor, 10) / 100).toFixed(2);
  document.documentElement.style.setProperty("--input-opacity", opacidadDecimal);
  localStorage.setItem("inputOpacityBuro", valor);

  const valText = document.getElementById("inputOpacityVal");
  if (valText) valText.textContent = `${valor}%`;

  const slider = document.getElementById("inputOpacitySlider");
  if (slider && slider.value !== String(valor)) slider.value = valor;

  actualizarColoresDerivados();
}

function inicializarOpacidadCampos() {
  const opacidadGuardada = localStorage.getItem("inputOpacityBuro") || "50";
  ajustarOpacidadCampos(opacidadGuardada);
}

const BG_IDB_NAME = "GeneradorPlantillasBgDB";
const BG_IDB_STORE = "wallpapers";
const BG_IDB_KEY = "custom_bg_media";
const BG_MAX_ANIMATED_BYTES = 100 * 1024 * 1024;
let currentBgObjectUrl = null;
let bgVisibilityListenerBound = false;

function liberarBgObjectUrlAnterior() {
  if (currentBgObjectUrl) {
    try {
      URL.revokeObjectURL(currentBgObjectUrl);
    } catch (_) {}
    currentBgObjectUrl = null;
  }
}

function abrirFondoIndexedDB() {
  return new Promise((resolve, reject) => {
    if (!window.indexedDB) {
      reject(new Error("IndexedDB no disponible en este navegador."));
      return;
    }
    const req = indexedDB.open(BG_IDB_NAME, 1);
    req.onupgradeneeded = (e) => {
      const db = e.target.result;
      if (!db.objectStoreNames.contains(BG_IDB_STORE)) {
        db.createObjectStore(BG_IDB_STORE);
      }
    };
    req.onsuccess = (e) => resolve(e.target.result);
    req.onerror = () => reject(req.error || new Error("No se pudo abrir IndexedDB."));
  });
}

async function guardarFondoEnIndexedDB(blob, mimeType, kind) {
  const db = await abrirFondoIndexedDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(BG_IDB_STORE, "readwrite");
    const store = tx.objectStore(BG_IDB_STORE);
    store.put({ blob, mimeType, kind, updatedAt: Date.now() }, BG_IDB_KEY);
    tx.oncomplete = () => {
      db.close();
      resolve();
    };
    tx.onerror = () => {
      db.close();
      reject(tx.error || new Error("Error guardando fondo en IndexedDB."));
    };
  });
}

async function obtenerFondoDeIndexedDB() {
  const db = await abrirFondoIndexedDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(BG_IDB_STORE, "readonly");
    const store = tx.objectStore(BG_IDB_STORE);
    const req = store.get(BG_IDB_KEY);
    req.onsuccess = () => {
      db.close();
      resolve(req.result || null);
    };
    req.onerror = () => {
      db.close();
      reject(req.error || new Error("Error leyendo fondo de IndexedDB."));
    };
  });
}

async function borrarFondoDeIndexedDB() {
  try {
    const db = await abrirFondoIndexedDB();
    await new Promise((resolve) => {
      const tx = db.transaction(BG_IDB_STORE, "readwrite");
      tx.objectStore(BG_IDB_STORE).delete(BG_IDB_KEY);
      tx.oncomplete = () => {
        db.close();
        resolve();
      };
      tx.onerror = () => {
        db.close();
        resolve();
      };
    });
  } catch (err) {
    console.warn("No se pudo limpiar IndexedDB:", err);
  }
}

function actualizarControlesFondoUI(oscuridad) {
  const removeBtn = document.getElementById("removeBgBtn");
  const adjustWrap = document.getElementById("bgAdjustWrap");
  const slider = document.getElementById("bgDarknessSlider");
  const valText = document.getElementById("bgDarknessVal");

  if (removeBtn) removeBtn.style.display = "block";
  if (adjustWrap) adjustWrap.style.display = "block";
  if (slider) slider.value = oscuridad;
  if (valText) valText.textContent = `${oscuridad}%`;
}

function asegurarListenerVisibilidadFondo() {
  if (bgVisibilityListenerBound) return;
  bgVisibilityListenerBound = true;
  document.addEventListener("visibilitychange", () => {
    const video = document.getElementById("customBgVideo");
    if (!video || !document.body.classList.contains("has-custom-video")) return;
    if (document.hidden) {
      video.pause();
    } else if (video.getAttribute("src")) {
      video.play().catch(() => {});
    }
  });
}

function detenerVideoFondoDOM() {
  const wrap = document.getElementById("customBgVideoWrap");
  const video = document.getElementById("customBgVideo");
  if (video) {
    video.onerror = null;
    video.pause();
    video.removeAttribute("src");
    video.load();
  }
  if (wrap) wrap.style.display = "none";
  document.body.classList.remove("has-custom-video");
}

function aplicarFondoVideoEnDOM(videoUrl, oscuridad = "40") {
  const oscuridadDecimal = (parseInt(oscuridad, 10) / 100).toFixed(2);
  const wrap = document.getElementById("customBgVideoWrap");
  const video = document.getElementById("customBgVideo");
  if (!wrap || !video) return;

  document.body.classList.remove("has-custom-bg");
  document.documentElement.style.removeProperty("--custom-bg-url");
  document.documentElement.style.setProperty("--bg-darkness", oscuridadDecimal);

  video.muted = true;
  video.loop = true;
  video.playsInline = true;
  video.onerror = () => {
    notificar("error", "Video Incompatible", "Tu navegador no pudo reproducir este formato. Usa MP4 (H.264), WebM o GIF.");
    quitarFondoPersonalizado();
  };
  video.src = videoUrl;
  wrap.style.display = "block";
  document.body.classList.add("has-custom-video");
  asegurarListenerVisibilidadFondo();

  if (!document.hidden) {
    video.play().catch(() => {});
  }

  actualizarControlesFondoUI(oscuridad);
}

function esArchivoVideoFondo(file) {
  const nombre = (file.name || "").toLowerCase();
  return file.type.startsWith("video/") || /\.(mp4|webm|mov|m4v)$/i.test(nombre);
}

function esImagenAnimadaFondo(file) {
  const nombre = (file.name || "").toLowerCase();
  return (
    file.type === "image/gif" ||
    file.type === "image/webp" ||
    /\.(gif|webp)$/i.test(nombre)
  );
}

async function manejarSubidaFondo(event) {
  const file = event.target.files[0];
  event.target.value = "";
  if (!file) return;

  const esVideo = esArchivoVideoFondo(file);
  const esImagen = file.type.startsWith("image/") || /\.(jpg|jpeg|png|gif|webp|bmp)$/i.test(file.name || "");

  if (!esVideo && !esImagen) {
    notificar("error", "Archivo Inválido", "Selecciona una imagen (JPG, PNG, GIF, WebP) o un video (MP4, WebM, MOV).");
    return;
  }

  const oscuridad = localStorage.getItem("customBgDarknessBuro") || "40";

  // Videos y GIF/WebP animados se almacenan directamente en IndexedDB sin re-codificar a JPEG
  if (esVideo || esImagenAnimadaFondo(file)) {
    if (file.size > BG_MAX_ANIMATED_BYTES) {
      notificar("warning", "Archivo Demasiado Pesado", "El fondo animado supera los 100 MB. Usa un clip o GIF más liviano para mantener el rendimiento.");
      return;
    }

    liberarBgObjectUrlAnterior();
    const objectUrl = URL.createObjectURL(file);
    currentBgObjectUrl = objectUrl;

    try {
      const kind = esVideo ? "video" : "animated-image";
      await guardarFondoEnIndexedDB(file, file.type || (esVideo ? "video/mp4" : "image/gif"), kind);
      localStorage.removeItem("customBgImageBuro");
      localStorage.setItem("customBgTipoBuro", "indexeddb");
    } catch (err) {
      console.error("Error guardando fondo animado en IndexedDB:", err);
      notificar("warning", "Aviso de Almacenamiento", "El fondo animado se aplicó en esta sesión, pero el navegador bloqueó el guardado permanente.");
    }

    if (esVideo) {
      aplicarFondoVideoEnDOM(objectUrl, oscuridad);
      notificar("success", "Video de Fondo Aplicado", "Fondo animado en video configurado. Se pausa automáticamente al cambiar de pestaña.");
    } else {
      aplicarFondoEnDOM(objectUrl, oscuridad);
      notificar("success", "Fondo Animado Aplicado", "Imagen / GIF animado establecido correctamente.");
    }
    return;
  }

  // Imágenes estáticas (JPG, PNG, etc.): optimizar resolución y mantener compatibilidad con localStorage
  const reader = new FileReader();
  reader.onload = function(e) {
    const img = new Image();
    img.onload = async function() {
      const canvas = document.createElement("canvas");
      let width = img.width;
      let height = img.height;
      const MAX_SIZE = 1920;

      if (width > MAX_SIZE || height > MAX_SIZE) {
        if (width > height) {
          height = Math.round((height * MAX_SIZE) / width);
          width = MAX_SIZE;
        } else {
          width = Math.round((width * MAX_SIZE) / height);
          height = MAX_SIZE;
        }
      }

      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext("2d");
      ctx.drawImage(img, 0, 0, width, height);

      const dataUrlOptimizado = canvas.toDataURL("image/jpeg", 0.85);
      liberarBgObjectUrlAnterior();
      await borrarFondoDeIndexedDB();
      localStorage.removeItem("customBgTipoBuro");

      try {
        localStorage.setItem("customBgImageBuro", dataUrlOptimizado);
        aplicarFondoEnDOM(dataUrlOptimizado, oscuridad);
        notificar("success", "Fondo Aplicado", "Imagen de fondo establecida correctamente.");
      } catch (err) {
        console.error("Error guardando imagen:", err);
        aplicarFondoEnDOM(dataUrlOptimizado, oscuridad);
        notificar("warning", "Aviso de Almacenamiento", "La imagen se aplicó en pantalla pero es muy pesada para guardarse permanentemente.");
      }
    };
    img.src = e.target.result;
  };
  reader.readAsDataURL(file);
}

function aplicarFondoEnDOM(dataUrl, oscuridad = "40") {
  detenerVideoFondoDOM();
  const oscuridadDecimal = (parseInt(oscuridad, 10) / 100).toFixed(2);
  document.documentElement.style.setProperty("--custom-bg-url", `url("${dataUrl}")`);
  document.documentElement.style.setProperty("--bg-darkness", oscuridadDecimal);
  document.body.classList.add("has-custom-bg");

  actualizarControlesFondoUI(oscuridad);
}

function ajustarOscuridadFondo(valor) {
  const oscuridadDecimal = (parseInt(valor, 10) / 100).toFixed(2);
  document.documentElement.style.setProperty("--bg-darkness", oscuridadDecimal);
  localStorage.setItem("customBgDarknessBuro", valor);

  const valText = document.getElementById("bgDarknessVal");
  if (valText) valText.textContent = `${valor}%`;
}

async function quitarFondoPersonalizado() {
  localStorage.removeItem("customBgImageBuro");
  localStorage.removeItem("customBgTipoBuro");
  localStorage.removeItem("customBgDarknessBuro");

  liberarBgObjectUrlAnterior();
  detenerVideoFondoDOM();
  await borrarFondoDeIndexedDB();

  document.body.classList.remove("has-custom-bg");
  document.documentElement.style.removeProperty("--custom-bg-url");
  document.documentElement.style.removeProperty("--bg-darkness");

  const removeBtn = document.getElementById("removeBgBtn");
  const adjustWrap = document.getElementById("bgAdjustWrap");

  if (removeBtn) removeBtn.style.display = "none";
  if (adjustWrap) adjustWrap.style.display = "none";

  notificar("info", "Fondo Restaurado", "Se quitó el fondo personalizado.");
}

async function inicializarFondoPersonalizado() {
  const tipoGuardado = localStorage.getItem("customBgTipoBuro");
  const bgGuardado = localStorage.getItem("customBgImageBuro");
  const oscuridadGuardada = localStorage.getItem("customBgDarknessBuro") || "15";

  if (tipoGuardado === "indexeddb") {
    try {
      const registro = await obtenerFondoDeIndexedDB();
      if (registro && registro.blob) {
        liberarBgObjectUrlAnterior();
        const objectUrl = URL.createObjectURL(registro.blob);
        currentBgObjectUrl = objectUrl;
        if (registro.kind === "video") {
          aplicarFondoVideoEnDOM(objectUrl, oscuridadGuardada);
        } else {
          aplicarFondoEnDOM(objectUrl, oscuridadGuardada);
        }
        return;
      }
    } catch (err) {
      console.warn("Error cargando fondo animado de IndexedDB:", err);
    }
  }

  if (bgGuardado) {
    aplicarFondoEnDOM(bgGuardado, oscuridadGuardada);
  }
}

function inicializarTema() {
  const modoGuardado = localStorage.getItem("temaModoBuro") || "dark";
  const accentGuardado = localStorage.getItem("temaAccentBuro") || "#0078D7";
  setModoTema(modoGuardado);
  document.documentElement.style.setProperty("--accent", accentGuardado);
  const colorPicker = document.getElementById("colorPicker");
  const colorHex = document.getElementById("colorHex");
  if (colorPicker) colorPicker.value = accentGuardado;
  if (colorHex) colorHex.value = accentGuardado.toUpperCase();
  actualizarColoresDerivados();
}

// ==========================================
// NOTAS DEL PARCHE / HISTORIAL DE VERSIONES
// ==========================================
const NOTAS_DEL_PARCHE = [
  {
    version: "v3.8",
    fecha: "31/12/2026",
    titulo: "Fondos Animados (Video MP4/WebM, GIF y WebP) & Pausa Inteligente",
    esActual: true,
    cambios: [
      {
        icono: "🎬",
        texto: "<strong>Wallpapers Animados:</strong> El menú <em>Personalizar</em> ahora permite subir videos en bucle (<code>MP4</code>, <code>WebM</code>) e imágenes animadas (<code>GIF</code>, <code>WebP</code>) sin congelar la animación."
      },
      {
        icono: "💾",
        texto: "<strong>Almacenamiento en IndexedDB:</strong> Los fondos pesados se guardan localmente en IndexedDB del navegador (sin usar Supabase ni llenar los 5 MB de LocalStorage)."
      },
      {
        icono: "🔋",
        texto: "<strong>Ahorro de Recursos y Oscuridad:</strong> El video se pausa automáticamente cuando cambias de pestaña y mantiene compatible el deslizador de oscuridad."
      }
    ]
  },
  {
    version: "v3.7",
    fecha: "21/12/2026",
    titulo: "Migración a Nueva Base de Datos, Categoría Previa Más Reciente & Filtro Favoritos",
    esActual: false,
    cambios: [
      {
        icono: "🗄️",
        texto: "<strong>Nueva Instancia Supabase:</strong> Conexión migrada y verificada con el respaldo completo de historial, hoja de control y lista oficial de usuarios."
      },
      {
        icono: "🏷️",
        texto: "<strong>Categoría Previa Más Reciente:</strong> Al validar una cédula duplicada, siempre se prioriza y muestra la última categoría asignada cronológicamente."
      },
      {
        icono: "⭐",
        texto: "<strong>Acceso Rápido Completo al Iniciar:</strong> El filtro <em>Mostrar solo favoritos</em> inicia desmarcado al cargar la página para mostrar todas las plantillas por defecto."
      },
      {
        icono: "🚀",
        texto: "<strong>Actualización Global Exclusiva:</strong> Botón <code>Actualizar Todos</code> reservado únicamente para <code>@cristofer.mora</code>."
      }
    ]
  },
  {
    version: "v3.6",
    fecha: "18/12/2026",
    titulo: "Optimización de Consumo (Egress) en Supabase & Carga Bajo Demanda",
    esActual: false,
    cambios: [
      {
        icono: "⚡",
        texto: "<strong>Sincronización Inteligente al Cambiar de Ventana:</strong> Si Realtime está conectado, volver desde otra ventana ya no vuelve a descargar 50 registros cada vez, evitando miles de consultas redundantes al día."
      },
      {
        icono: "📡",
        texto: "<strong>Polling Ligero con Realtime Activo:</strong> Se redujo el respaldo automático de 60s a 10 minutos cuando WebSocket Realtime está en línea."
      },
      {
        icono: "📋",
        texto: "<strong>Carga Bajo Demanda de Historial & Métricas:</strong> El Historial de Plantillas y su canal Realtime ahora cargan únicamente al abrir esa pestaña, con caché de 5 minutos en Métricas y Estadísticas (abriendo por defecto en 'Este Mes')."
      },
      {
        icono: "🎯",
        texto: "<strong>Consultas Específicas:</strong> Se reemplazaron lecturas completas (<code>*</code>) en Historial, Login y búsqueda de cédulas por columnas exactas y límites acotados."
      }
    ]
  },
  {
    version: "v3.5",
    fecha: "10/12/2026",
    titulo: "Gestor Dinámico de Categorías con Paleta de Colores & Sincronización Realtime",
    esActual: false,
    cambios: [
      {
        icono: "🏷️",
        texto: "<strong>Gestor Visual de Categorías (Solo Editores):</strong> Nuevo botón <code>🏷️ Categorías</code> en la Hoja de Control y en la barra lateral para agregar, editar, reordenar (▲ ▼) o quitar categorías del menú desplegable sin tocar código."
      },
      {
        icono: "🎨",
        texto: "<strong>Paleta de Colores para Categorías:</strong> Cada categoría permite escoger su color desde una paleta rápida de 14 tonos o un selector libre de color con vista previa de la píldora en vivo."
      },
      {
        icono: "⚡",
        texto: "<strong>Persistencia Compartida en Tiempo Real:</strong> Los cambios en categorías se guardan en Supabase y se transmiten automáticamente por Realtime al resto de usuarios conectados."
      }
    ]
  },
  {
    version: "v3.4",
    fecha: "03/12/2026",
    titulo: "División de Carta de Descargo (Con Dispositivo / Sin Dispositivo) en No Procede",
    esActual: false,
    cambios: [
      {
        icono: "📄",
        texto: "<strong>Carta de Descargo Con Dispositivo:</strong> Muestra y valida los 4 campos de equipo (fecha de activación, expiración, desactivación y terminal ligado) e incluye el detalle de penalidad por retiro anticipado."
      },
      {
        icono: "📵",
        texto: "<strong>Carta de Descargo Sin Dispositivo:</strong> Nueva casilla independiente para casos sin cobro de equipo; oculta los campos de fechas/terminal y genera la plantilla limpia solo con montos y condiciones."
      },
      {
        icono: "📋",
        texto: "<strong>Trazabilidad en Historial:</strong> Diferenciación automática entre <code>Carta de Descargo (Con dispositivo)</code> y <code>Carta de Descargo (Sin dispositivo)</code> en el registro de historial."
      }
    ]
  },
  {
    version: "v3.3",
    fecha: "30/11/2026",
    titulo: "Gestor de Soporte con Paleta, Edición Completa de Usuarios & Alerta Control de Altas",
    esActual: false,
    cambios: [
      {
        icono: "🎧",
        texto: "<strong>Gestor de Soporte y Paleta de Colores:</strong> Nuevo panel para editores que permite agregar o retirar integrantes de Soporte, ajustar su posición (▲ ▼) y asignar cualquier color con paleta rápida y sincronización Realtime."
      },
      {
        icono: "👥",
        texto: "<strong>Edición Completa de Usuarios y Buscador:</strong> El administrador de usuarios ahora incluye botón <code>✏️ Editar</code> por fila (para modificar @usuario, nombre, contraseña y rol sin crear duplicados) y barra de búsqueda instantánea."
      },
      {
        icono: "🔊",
        texto: "<strong>Alerta Sonora de 3s para 'Control de Altas':</strong> Al asignar la categoría <em>Control de altas</em> en la Hoja de Control (o recibirla en tiempo real), suena una alerta automática limitada exactamente a 3 segundos."
      },
      {
        icono: "✨",
        texto: "<strong>Botones Modernos en Modales:</strong> Rediseño de los botones primarios, secundarios y de guardado en ventanas emergentes para modo claro y oscuro."
      }
    ]
  },
  {
    version: "v3.2",
    fecha: "25/11/2026",
    titulo: "Alertas 'No Procede', Exportación CSV Sin Límites, Seguridad Login & Generador Limpio",
    esActual: false,
    cambios: [
      {
        icono: "🚫",
        texto: "<strong>Notificación y Sonido Exclusivo de 'No Procede':</strong> Alerta visual <code>🚫 Limpieza No procede 🚫</code> con sonido exclusivo cuando un caso se marca como No procede o Rechazo en la Hoja de Control."
      },
      {
        icono: "📥",
        texto: "<strong>Exportador CSV Completo Sin Límite de 1,000:</strong> Descarga paginada automática de todos los registros desde Supabase, con filtros por agrupación o por plantilla específica y selector de cantidad."
      },
      {
        icono: "👈",
        texto: "<strong>Selección Directa Desde Panel Izquierdo:</strong> Se ocultó el selector desplegable redundante en el Generador dejando el índice lateral de Acceso Rápido con indicador visual de plantilla activa."
      },
      {
        icono: "🔢",
        texto: "<strong>Orden Actualizado en 'No Procede':</strong> Prioridad de campos ajustada a 1° Facturas Pendientes, 2° Saldo WritteOff y 3° Cero Pagos."
      },
      {
        icono: "🔐",
        texto: "<strong>Seguridad de Acceso y Cierre de Sesión:</strong> Se eliminaron las pistas de contraseñas y el autorregistro en el inicio de sesión (usuarios creados únicamente por editores/admin) y se añadió acceso visible de Cerrar Sesión."
      }
    ]
  },
  {
    version: "v3.1",
    fecha: "04/11/2026",
    titulo: "Lanzamiento Oficial Historial de Plantillas, Métricas de Agentes y Control de Límites",
    esActual: false,
    cambios: [
      {
        icono: "🚀",
        texto: "<strong>Historial de Plantillas Oficial:</strong> Se gradúa a módulo oficial del sistema, con búsqueda instantánea directa contra la base de datos completa de Supabase."
      },
      {
        icono: "📊",
        texto: "<strong>Métricas de Agentes y Plantillas:</strong> Nuevo panel analítico en el Historial para visualizar el ranking de agentes por volumen de trámites, las plantillas más utilizadas y KPIs filtrables por Hoy, Este Mes o rango de fechas."
      },
      {
        icono: "🔄",
        texto: "<strong>Botón 'Recuperar Última Gestión':</strong> Permite a cada agente restaurar con un solo clic los datos de su último trámite realizado (gestión, DTS, plantilla, montos y cliente)."
      },
      {
        icono: "🛑",
        texto: "<strong>Validación de Límites en Limpiezas (₡2,750 - ₡63,000):</strong> Se implementa bloqueo automático si el total condonado está fuera de este rango, impidiendo generar la plantilla o subirla si supera los ₡63,000 colones."
      },
      {
        icono: "📝",
        texto: "<strong>Plantilla 'Sin Información' Actualizada:</strong> Nuevo formato oficial de rechazo por información incompleta con estructura limpia y profesional."
      },
      {
        icono: "✨",
        texto: "<strong>Estandarización de Textos:</strong> Todos los motivos y detalles en el historial ahora se formatean automáticamente con mayúsculas y minúsculas uniformes (Title Case)."
      }
    ]
  },
  {
    version: "v3.0",
    fecha: "01/11/2026",
    titulo: "Historial de Plantillas, Registro DTS & Diferenciación de Limpiezas y REC",
    esActual: false,
    cambios: [
      {
        icono: "📋",
        texto: "<strong>Historial de Plantillas (BETA):</strong> Módulo independiente para registrar y auditar todos los trámites generados (Limpiezas de saldos, REC, Visto Bueno, No Procede, Rechazos, NC, etc.), con almacenamiento seguro en Supabase y LocalStorage."
      },
      {
        icono: "🧹",
        texto: "<strong>Integración & Diferenciación de Limpiezas y REC:</strong> Las limpiezas aprobadas suben automáticamente a su hoja de control y también se auditan en el Historial con distintivo <code>🧹 LIMPIEZA (HOJA)</code>, diferenciándose de las condonaciones <code>📦 LIMPIEZA REC</code>."
      },
      {
        icono: "🏢",
        texto: "<strong>Campo DTS para Distribuidor:</strong> Se añade la casilla obligatoria DTS en todas las plantillas para registrar el distribuidor que remitió la gestión."
      },
      {
        icono: "🆔",
        texto: "<strong>Cédula Obligatoria en Rechazos:</strong> Los rechazos ahora solicitan de forma obligatoria el número de documento/cédula asociado para su registro y trazabilidad."
      },
      {
        icono: "💰",
        texto: "<strong>Registro Detallado de Montos y Condiciones:</strong> Guarda automáticamente los montos desglosados (Write Off, Facturas Pendientes, Cero Pagos) y las causales específicas de No Procede o Rechazo."
      }
    ]
  },
  {
    version: "v2.9",
    fecha: "17/10/2026",
    titulo: "Scroll Independiente en Plantillas, Control de Calculadora & Inversión de Contraste",
    esActual: false,
    cambios: [
      {
        icono: "📜",
        texto: "<strong>Scroll Independiente en Acceso Rápido:</strong> La lista de plantillas ahora cuenta con su propio desplazamiento vertical; la pantalla permanece estática sin tener que bajar toda la página para explorar las opciones."
      },
      {
        icono: "🧮",
        texto: "<strong>Botón para Desactivar/Activar Calculadora:</strong> Ahora es posible ocultar o mostrar completamente la calculadora desde la barra lateral, desde el panel de personalización o con el botón ✕ en su cabecera."
      },
      {
        icono: "🌓",
        texto: "<strong>Corrección de Contraste (Modo Oscuro / Claro):</strong> Los títulos de 'Acceso Rápido' y 'Calculadora', el botón 'Fijar', y las acciones de 'Generar Plantilla' y 'Copiar al portapapeles' ahora muestran texto blanco nítido en modo oscuro y texto negro/oscuro en modo claro."
      }
    ]
  },
  {
    version: "v2.8",
    fecha: "13/10/2026",
    titulo: "Fijación con Pin del Generador & Estilo Cápsula Píldora",
    esActual: false,
    cambios: [
      {
        icono: "📌",
        texto: "<strong>Fijación Dinámica (Pin):</strong> Nuevo botón de pin en la cabecera del Generador de Plantillas. Al activarse, la tarjeta del generador permanece fija al hacer scroll hacia abajo para explorar todas las plantillas del índice lateral."
      },
      {
        icono: "💊",
        texto: "<strong>Estilo de Botones Píldora:</strong> Rediseño de los botones principales del generador con bordes redondeados tipo cápsula, destello de vidrio y degradado suave inspirado en el Generador NC."
      },
      {
        icono: "💾",
        texto: "<strong>Persistencia del Pin:</strong> El estado fijado se recuerda automáticamente en el almacenamiento local para sesiones futuras."
      }
    ]
  },
  {
    version: "v2.7",
    fecha: "13/10/2026",
    titulo: "Sincronización Dinámica de Cards con Paleta de Colores & Opacidad",
    esActual: false,
    cambios: [
      {
        icono: "🎨",
        texto: "<strong>Fondo Dinámico de Tarjetas (--card-bg):</strong> Las tarjetas ahora adoptan automáticamente el color elegido en la paleta de acento con fórmula <code>rgba(R, G, B, calc(var(--input-opacity) * 0.1))</code>."
      },
      {
        icono: "🃏",
        texto: "<strong>Unificación Visual en Todos los Cards:</strong> Aplicado globalmente al contenedor del generador, panel de acceso rápido, calculadora, tabla de control, métricas KPI y cajas auxiliares."
      },
      {
        icono: "🎚️",
        texto: "<strong>Control Preciso de Tinte:</strong> Ajustable en tiempo real mediante el deslizador de opacidad en el menú 'Personalizar'."
      }
    ]
  },
  {
    version: "v2.6",
    fecha: "11/10/2026",
    titulo: "Paginación con Scroll Infinito, Búsqueda Global & Métricas Históricas",
    esActual: false,
    cambios: [
      {
        icono: "📜",
        texto: "<strong>Scroll Infinito Bajo Demanda:</strong> Carga inicial rápida y ligera de 150 registros recientes con descarga progresiva de días anteriores al deslizar la tabla hacia abajo."
      },
      {
        icono: "🔍",
        texto: "<strong>Búsqueda Inteligente en Supabase:</strong> Si buscas una cédula o agente que no está en la vista actual, presiona Enter o escribe su número para encontrarlo de inmediato en todo el historial."
      },
      {
        icono: "📥",
        texto: "<strong>Exportador CSV Histórico Completo:</strong> Ahora descarga el 100% de los registros de cualquier rango de fechas o mes seleccionado directamente desde la base de datos."
      },
      {
        icono: "📊",
        texto: "<strong>Métricas & Gráficas del Mes Completo:</strong> Las estadísticas y tabla dinámica ahora procesan todo el historial del mes en curso sin cortes."
      }
    ]
  },
  {
    version: "v2.5",
    fecha: "07/10/2026",
    titulo: "Rediseño de Selectores, Centrado Matemático & Transparencia Cristal",
    esActual: false,
    cambios: [
      {
        icono: "🎨",
        texto: "<strong>Menús Desplegables Píldora (Custom Dropdowns):</strong> Nuevo diseño redondeado con bordes suaves, flecha integrada y centrado horizontal/vertical exacto del texto."
      },
      {
        icono: "💎",
        texto: "<strong>Transparencia 100% Cristal:</strong> Eliminación de difuminados/backdrop-blur opacos en formularios y cabecera de la tabla de control, logrando visibilidad cristalina del fondo personalizado."
      },
      {
        icono: "✨",
        texto: "<strong>Restauración de Colores Pastel:</strong> Soporte para los tonos característicos de Fabricio (#9ccc65), Enoc (#fbc02d), María (#f8bbd0) y demás con texto blanco nítido (#ffffff) y sombra de contraste."
      },
      {
        icono: "🖱️",
        texto: "<strong>Optimización de Scroll:</strong> Aislamiento de desplazamiento mediante <code>overscroll-behavior: contain</code> evitando saltos de pantalla indeseados en la tabla."
      }
    ]
  },
  {
    version: "v2.4",
    fecha: "04/10/2026",
    titulo: "Panel de Métricas, Tabla Dinámica & Exportación CSV Avanzada",
    esActual: false,
    cambios: [
      {
        icono: "📈",
        texto: "<strong>Panel de Métricas KPI:</strong> Tarjetas en tiempo real con contador de limpiezas totales, montos procesados y desglose por motivo/soporte."
      },
      {
        icono: "📊",
        texto: "<strong>Tabla Dinámica (Pivot Matrix):</strong> Vista de resumen matricial cruzando responsables vs motivos de limpieza con totales automáticos."
      },
      {
        icono: "📥",
        texto: "<strong>Exportador CSV con Rango de Fechas:</strong> Descarga de registros a Excel/CSV filtrados por 'Hoy', 'Este Mes' o fechas personalizadas."
      }
    ]
  },
  {
    version: "v2.3",
    fecha: "01/10/2026",
    titulo: "Sincronización en la Nube con Supabase Realtime & Sistema de Roles",
    esActual: false,
    cambios: [
      {
        icono: "⚡",
        texto: "<strong>Sincronización Realtime:</strong> Base de datos PostgreSQL con Supabase para actualización colaborativa instantánea entre múltiples usuarios."
      },
      {
        icono: "🔐",
        texto: "<strong>Control de Acceso & Roles:</strong> Roles de Administrador, Editor y Lector con panel de gestión de contraseñas y permisos."
      },
      {
        icono: "⏳",
        texto: "<strong>Estado 'En Proceso':</strong> Nueva columna de estado para marcar limpiezas en trámite, reversadas o completadas."
      }
    ]
  },
  {
    version: "v2.0",
    fecha: "25/09/2026",
    titulo: "Motor de Personalización Visual & Arquitectura Modular",
    esActual: false,
    cambios: [
      {
        icono: "🖼️",
        texto: "<strong>Fondos Personalizados:</strong> Subida de imágenes locales o enlaces web con deslizador de oscurecimiento dinámico."
      },
      {
        icono: "🌓",
        texto: "<strong>Temas Claro / Oscuro:</strong> Conmutador de temas y selector de color de acento persistente en LocalStorage."
      },
      {
        icono: "🧮",
        texto: "<strong>Calculadora Integrada:</strong> Herramienta matemática rápida para sumar facturas y saldos sin salir del sistema."
      },
      {
        icono: "📦",
        texto: "<strong>Refactorización Modular:</strong> Separación del código fuente en módulos JS/CSS independientes y seguros."
      }
    ]
  },
  {
    version: "v1.0",
    fecha: "15/09/2026",
    titulo: "Lanzamiento Inicial del Generador de Plantillas BURO",
    esActual: false,
    cambios: [
      {
        icono: "📋",
        texto: "<strong>Generador de Plantillas:</strong> Formateo automatizado para Procede, No Procede, NC, Cero Pagos y Write Off."
      },
      {
        icono: "⭐",
        texto: "<strong>Accesos Rápidos:</strong> Botones superiores para copiar y gestionar plantillas frecuentes con un solo clic."
      },
      {
        icono: "💾",
        texto: "<strong>Almacenamiento Local:</strong> Respaldo inicial de registros de limpiezas en LocalStorage."
      }
    ]
  }
];

function abrirModalNotasParche() {
  const modal = document.getElementById("modalNotasParche");
  const contenedor = document.getElementById("contenedorNotasParche");
  if (!modal || !contenedor) return;

  contenedor.innerHTML = NOTAS_DEL_PARCHE.map(patch => `
    <div class="patch-card ${patch.esActual ? 'latest-patch' : ''}">
      <div class="patch-header">
        <div style="display: flex; align-items: center; gap: 8px; flex-wrap: wrap;">
          <span class="patch-version-tag">${patch.version}</span>
          ${patch.esActual ? '<span class="patch-badge-latest">Última Versión</span>' : ''}
          <strong style="font-size: 0.95rem; color: var(--text-primary);">${patch.titulo}</strong>
        </div>
        <span class="patch-date">📅 ${patch.fecha}</span>
      </div>
      <ul class="patch-list">
        ${patch.cambios.map(c => `
          <li>
            <span class="patch-item-icon">${c.icono}</span>
            <div class="patch-item-text">${c.texto}</div>
          </li>
        `).join('')}
      </ul>
    </div>
  `).join('');

  modal.style.display = "flex";
}

function cerrarModalNotasParche() {
  const modal = document.getElementById("modalNotasParche");
  if (modal) modal.style.display = "none";
}

// ==========================================
// FUNCIÓN DE FIJACIÓN (PIN) DEL GENERADOR
// ==========================================
function togglePinGenerador() {
  const card = document.getElementById("cardGenerador") || document.querySelector("#vistaGenerador .container");
  if (!card) return;

  const isPinned = card.classList.toggle("pinned");
  try {
    localStorage.setItem("generadorPinnedBuro", isPinned ? "true" : "false");
  } catch (e) {}

  actualizarEstadoPinUI(isPinned);

  if (typeof notificar === "function") {
    if (isPinned) {
      notificar("info", "📌 Generador Fijado", "El generador permanecerá visible al desplazarte hacia abajo para ver las demás plantillas.");
    } else {
      notificar("info", "Generador Desfijado", "El generador volvió a su posición estándar.");
    }
  }
}

function actualizarEstadoPinUI(isPinned) {
  const btn = document.getElementById("btnPinGenerador");
  if (!btn) return;
  if (isPinned) {
    btn.classList.add("active");
    btn.title = "Generador fijado. Clic para desfijar.";
    const text = btn.querySelector(".pin-text");
    if (text) text.textContent = "Fijado";
  } else {
    btn.classList.remove("active");
    btn.title = "Fijar generador para que baje al hacer scroll y ver las demás plantillas";
    const text = btn.querySelector(".pin-text");
    if (text) text.textContent = "Fijar";
  }
}

function inicializarPinGenerador() {
  const pinned = localStorage.getItem("generadorPinnedBuro") === "true";
  const card = document.getElementById("cardGenerador") || document.querySelector("#vistaGenerador .container");
  if (card && pinned) {
    card.classList.add("pinned");
  }
  actualizarEstadoPinUI(pinned);
}

// ==========================================
// FUNCIÓN DE ACTIVACIÓN / DESACTIVACIÓN CALCULADORA
// ==========================================
function toggleVisibilidadCalculadora(forzarEstado) {
  const calc = document.querySelector(".calculadora");
  if (!calc) return;
  const actualmenteVisible = calc.style.display !== "none" && !calc.classList.contains("desactivada");
  const nuevoEstado = (typeof forzarEstado === "boolean") ? forzarEstado : !actualmenteVisible;
  
  if (nuevoEstado) {
    calc.style.display = "";
    calc.classList.remove("desactivada");
    try { localStorage.setItem("calculadoraVisibleBuro", "true"); } catch (e) {}
    if (typeof notificar === "function") notificar("info", "🧮 Calculadora Activada", "La calculadora ahora está disponible en pantalla.");
  } else {
    calc.style.display = "none";
    calc.classList.add("desactivada");
    try { localStorage.setItem("calculadoraVisibleBuro", "false"); } catch (e) {}
    if (typeof notificar === "function") notificar("info", "Calculadora Desactivada", "La calculadora se ha ocultado de la pantalla.");
  }
  actualizarUICalculadora(nuevoEstado);
}

function actualizarUICalculadora(visible) {
  const btnSidebar = document.getElementById("sidebarBtnCalculadora");
  const chk = document.getElementById("chkToggleCalculadora");
  if (btnSidebar) {
    if (visible) {
      btnSidebar.classList.add("active");
      btnSidebar.title = "Desactivar Calculadora (Actualmente Activa)";
    } else {
      btnSidebar.classList.remove("active");
      btnSidebar.title = "Activar Calculadora (Actualmente Desactivada)";
    }
  }
  if (chk) chk.checked = visible;
}

function inicializarEstadoCalculadora() {
  const guardado = localStorage.getItem("calculadoraVisibleBuro");
  const visible = guardado !== "false";
  const calc = document.querySelector(".calculadora");
  if (calc) {
    if (!visible) {
      calc.style.display = "none";
      calc.classList.add("desactivada");
    } else {
      calc.style.display = "";
      calc.classList.remove("desactivada");
    }
  }
  actualizarUICalculadora(visible);
}


