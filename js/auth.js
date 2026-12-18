// ==========================================
// SISTEMA DE USUARIOS, LOGIN, REGISTRO Y ADMIN
// ==========================================

function guardarAuthLocalSeguro(clave, valor) {
  try {
    if (valor === null || valor === undefined) {
      localStorage.removeItem(clave);
    } else {
      localStorage.setItem(clave, typeof valor === "string" ? valor : JSON.stringify(valor));
    }
  } catch (e) {
    console.warn(`Aviso: No se pudo guardar ${clave} en localStorage:`, e);
  }
}

let listaUsuarios = USUARIOS_INICIALES;
try {
  const guardados = localStorage.getItem(STORAGE_KEY_USERS_V6);
  if (guardados) listaUsuarios = JSON.parse(guardados) || USUARIOS_INICIALES;
} catch (e) {
  listaUsuarios = USUARIOS_INICIALES;
}

let usuarioLogueado = null;
try {
  const auth = localStorage.getItem(STORAGE_KEY_AUTH);
  if (auth) usuarioLogueado = JSON.parse(auth) || null;
} catch (e) {
  usuarioLogueado = null;
}

async function cargarUsuariosDesdeSupabase() {
  if (!supabaseClient) return;
  try {
    const { data, error } = await supabaseClient
      .from("usuarios_permisos")
      .select("id, usuario, nombre, password, rol, activo");
    if (!error && data && data.length > 0) {
      const cfgRow = data.find(u => u.usuario === "__config_soporte__");
      if (cfgRow && cfgRow.nombre && typeof aplicarConfigSoporteRemota === "function") {
        aplicarConfigSoporteRemota(cfgRow.nombre);
      }
      const cfgCatRow = data.find(u => u.usuario === "__config_categorias__");
      if (cfgCatRow && cfgCatRow.nombre && typeof aplicarConfigCategoriasRemota === "function") {
        aplicarConfigCategoriasRemota(cfgCatRow.nombre);
      }
      const cfgReloadRow = data.find(u => u.usuario === "__app_force_reload__");
      if (cfgReloadRow && cfgReloadRow.nombre && typeof aplicarSenalActualizacionGlobal === "function") {
        aplicarSenalActualizacionGlobal(cfgReloadRow.nombre, "startup");
      }
      listaUsuarios = data
        .filter(u => u.usuario !== "__config_soporte__" && u.usuario !== "__config_categorias__" && u.usuario !== "__app_force_reload__")
        .map(u => ({
          id: u.id,
          usuario: (u.usuario || u.nombre).trim().toLowerCase(),
          nombre: u.nombre || u.usuario,
          password: u.password || "123456",
          rol: u.rol || "solicitante",
          activo: u.activo !== false
        }));
      guardarAuthLocalSeguro(STORAGE_KEY_USERS, listaUsuarios);
      
      // Refrescar permisos de la sesión activa
      if (usuarioLogueado) {
        const match = listaUsuarios.find(u => u.usuario === usuarioLogueado.usuario);
        if (match) {
          usuarioLogueado = match;
          guardarAuthLocalSeguro(STORAGE_KEY_AUTH, usuarioLogueado);
          actualizarUIUsuario();
        }
      }
    }
  } catch (err) {
    console.error("Error cargando usuarios:", err);
  }
}

function esEditor() {
  return usuarioLogueado && usuarioLogueado.rol === "editor";
}

function esAdmin() {
  return Boolean(usuarioLogueado && String(usuarioLogueado.usuario || "").trim().toLowerCase() === "cristofer.mora");
}

function cambiarTabLogin(tab) {
  const btnIngreso = document.getElementById("tabLoginIngreso");
  const formIngreso = document.getElementById("formIngreso");
  if (btnIngreso) btnIngreso.classList.add("active");
  if (formIngreso) formIngreso.style.display = "block";
}

function togglePasswordVisibilidad(inputId, iconElem) {
  const input = document.getElementById(inputId);
  if (input.type === "password") {
    input.type = "text";
    iconElem.textContent = "🙈";
  } else {
    input.type = "password";
    iconElem.textContent = "👁️";
  }
}

function mostrarErrorLogin(mensaje) {
  const fb = document.getElementById("loginFeedback");
  if (fb) {
    fb.style.display = "block";
    fb.style.background = "rgba(211, 47, 47, 0.25)";
    fb.style.border = "1px solid #d32f2f";
    fb.style.color = "#ff8a80";
    fb.innerHTML = `⚠️ ${mensaje}`;
  }
  notificar("error", "Acceso Inválido", mensaje);
}

async function ejecutarLogin() {
  const fb = document.getElementById("loginFeedback");
  if (fb) fb.style.display = "none";

  const userInput = (document.getElementById("txtLoginUser").value || "").trim().toLowerCase();
  const passInput = (document.getElementById("txtLoginPass").value || "").trim();

  if (!userInput || !passInput) {
    mostrarErrorLogin("Por favor ingresa tu usuario y tu contraseña.");
    return;
  }

  const userNorm = normalizarStr(userInput);
  const passNorm = normalizarStr(passInput);

  // Intentar validar en Supabase primero si está conectado
  let usuarioValido = null;

  if (supabaseClient) {
    try {
      const qSafe = userInput.replace(/[,()'"]/g, "");
      let queryLogin = supabaseClient
        .from("usuarios_permisos")
        .select("id, usuario, nombre, password, rol, activo")
        .eq("activo", true);

      if (qSafe) {
        queryLogin = queryLogin.or(`usuario.ilike.%${qSafe}%,nombre.ilike.%${qSafe}%`).limit(10);
      } else {
        queryLogin = queryLogin.limit(10);
      }

      const { data, error } = await queryLogin;

      if (!error && data && data.length > 0) {
        const u = data.find(item => {
          const uMatch = normalizarStr(item.usuario) === userNorm || normalizarStr(item.nombre) === userNorm;
          const pMatch = item.password === passInput || normalizarStr(item.password) === passNorm;
          return uMatch && pMatch;
        });
        if (u) {
          usuarioValido = {
            id: u.id,
            usuario: (u.usuario || u.nombre).trim().toLowerCase(),
            nombre: u.nombre || u.usuario,
            rol: u.rol || "solicitante",
            activo: true
          };
        }
      }
    } catch (e) {
      console.warn("Error validando en Supabase:", e);
    }
  }

  // Respaldo en base de datos local (incluye a los 28 agentes y soporte)
  if (!usuarioValido) {
    const localUser = listaUsuarios.find(u => {
      if (!u.activo) return false;
      const uMatch = normalizarStr(u.usuario) === userNorm || normalizarStr(u.nombre) === userNorm;
      const pMatch = u.password === passInput || normalizarStr(u.password) === passNorm;
      return uMatch && pMatch;
    });
    if (localUser) {
      usuarioValido = localUser;
    }
  }

  if (!usuarioValido) {
    mostrarErrorLogin("Usuario o contraseña incorrectos. Verifica tus datos.");
    return;
  }

  usuarioLogueado = usuarioValido;
  const recordar = document.getElementById("chkRecordarSesion").checked;
  if (recordar) {
    guardarAuthLocalSeguro(STORAGE_KEY_AUTH, usuarioLogueado);
  } else {
    try { sessionStorage.setItem(STORAGE_KEY_AUTH, JSON.stringify(usuarioLogueado)); } catch (e) {}
  }

  if (fb) {
    fb.style.display = "block";
    fb.style.background = "rgba(46, 125, 50, 0.25)";
    fb.style.border = "1px solid #4caf50";
    fb.style.color = "#a5d6a7";
    fb.innerHTML = `✅ ¡Bienvenido(a), <strong>${usuarioLogueado.nombre}</strong>!`;
  }

  setTimeout(() => {
    document.getElementById("modalLogin").style.display = "none";
    if (fb) fb.style.display = "none";
    actualizarUIUsuario();
    notificar("success", "Sesión Iniciada", `Bienvenido(a), <strong>${usuarioLogueado.nombre}</strong>.`);
  }, 300);
}

async function ejecutarRegistro() {
  notificar("warning", "Registro Deshabilitado", "El autorregistro está deshabilitado. Solicita a un administrador o editor la creación de tu usuario de forma oficial.");
}

function cerrarSesionUsuario() {
  usuarioLogueado = null;
  guardarAuthLocalSeguro(STORAGE_KEY_AUTH, null);
  try { sessionStorage.removeItem(STORAGE_KEY_AUTH); } catch (e) {}

  document.getElementById("txtLoginUser").value = "";
  document.getElementById("txtLoginPass").value = "";
  const fb = document.getElementById("loginFeedback");
  if (fb) fb.style.display = "none";
  document.getElementById("modalLogin").style.display = "flex";
  cambiarTabLogin('ingreso');
  actualizarUIUsuario();
  notificar("info", "Sesión Cerrada", "Has salido del sistema.");
}

function actualizarUIUsuario() {
  const lblNombre = document.getElementById("lblUsuarioNombre");
  const lblUser = document.getElementById("lblUsuarioUser");
  const lblRol = document.getElementById("lblRolActual");
  const btnAdmin = document.getElementById("btnAdminUsuarios");
  const sidebarBtnAdmin = document.getElementById("sidebarBtnAdmin");
  const sidebarBtnConfigSoporte = document.getElementById("sidebarBtnConfigSoporte");
  const sidebarBtnConfigCategorias = document.getElementById("sidebarBtnConfigCategorias");
  const sidebarBtnForceUpdate = document.getElementById("sidebarBtnForceUpdate");
  const btnModalForceUpdate = document.getElementById("btnModalForceUpdate");
  const btnHojaConfigSoporte = document.getElementById("btnHojaConfigSoporte");
  const btnHojaConfigCategorias = document.getElementById("btnHojaConfigCategorias");
  const btnLogoutTop = document.getElementById("btnCerrarSesionTop");
  const btnLogoutSidebar = document.getElementById("sidebarBtnLogout") || document.querySelector(".btn-sidebar-logout");

  if (!usuarioLogueado) {
    if (lblNombre) lblNombre.textContent = "Invitado";
    if (lblUser) lblUser.textContent = "-";
    if (lblRol) {
      lblRol.textContent = "Sin Sesión";
      lblRol.className = "role-badge role-reader";
    }
    if (btnAdmin) btnAdmin.style.display = "none";
    if (sidebarBtnAdmin) sidebarBtnAdmin.style.display = "none";
    if (sidebarBtnConfigSoporte) sidebarBtnConfigSoporte.style.display = "none";
    if (sidebarBtnConfigCategorias) sidebarBtnConfigCategorias.style.display = "none";
    if (sidebarBtnForceUpdate) sidebarBtnForceUpdate.style.display = "none";
    if (btnModalForceUpdate) btnModalForceUpdate.style.display = "none";
    if (btnHojaConfigSoporte) btnHojaConfigSoporte.style.display = "none";
    if (btnHojaConfigCategorias) btnHojaConfigCategorias.style.display = "none";
    if (btnLogoutTop) btnLogoutTop.style.display = "none";
    if (btnLogoutSidebar) btnLogoutSidebar.style.display = "none";
  } else {
    if (lblNombre) lblNombre.textContent = usuarioLogueado.nombre;
    if (lblUser) lblUser.textContent = usuarioLogueado.usuario;
    if (btnLogoutTop) btnLogoutTop.style.display = "inline-flex";
    if (btnLogoutSidebar) btnLogoutSidebar.style.display = "flex";
    if (sidebarBtnForceUpdate) sidebarBtnForceUpdate.style.display = esAdmin() ? "flex" : "none";
    if (btnModalForceUpdate) btnModalForceUpdate.style.display = esAdmin() ? "inline-flex" : "none";
    if (esEditor()) {
      if (lblRol) {
        lblRol.textContent = "Editor";
        lblRol.className = "role-badge role-editor";
      }
      if (btnAdmin) btnAdmin.style.display = "inline-block";
      if (sidebarBtnAdmin) sidebarBtnAdmin.style.display = "flex";
      if (sidebarBtnConfigSoporte) sidebarBtnConfigSoporte.style.display = "flex";
      if (sidebarBtnConfigCategorias) sidebarBtnConfigCategorias.style.display = "flex";
      if (btnHojaConfigSoporte) btnHojaConfigSoporte.style.display = "inline-flex";
      if (btnHojaConfigCategorias) btnHojaConfigCategorias.style.display = "inline-flex";
    } else {
      if (lblRol) {
        lblRol.textContent = "Solicitante";
        lblRol.className = "role-badge role-reader";
      }
      if (btnAdmin) btnAdmin.style.display = "none";
      if (sidebarBtnAdmin) sidebarBtnAdmin.style.display = "none";
      if (sidebarBtnConfigSoporte) sidebarBtnConfigSoporte.style.display = "none";
      if (sidebarBtnConfigCategorias) sidebarBtnConfigCategorias.style.display = "none";
      if (btnHojaConfigSoporte) btnHojaConfigSoporte.style.display = "none";
      if (btnHojaConfigCategorias) btnHojaConfigCategorias.style.display = "none";
    }
  }
  renderizarTablaSheet();
}

// ==========================================
// ADMINISTRACIÓN DE USUARIOS (SOLO EDITORES)
// ==========================================
let _usuarioEditandoOriginal = null;
let _usuarioEditandoId = null;

function abrirModalAdminUsuarios() {
  if (!esEditor()) {
    notificar("error", "Acceso Restringido", "Solo administradores y editores pueden gestionar usuarios.");
    return;
  }
  cancelarEdicionUsuarioAdmin();
  const inpBuscar = document.getElementById("txtBuscarUsuarioAdmin");
  if (inpBuscar) inpBuscar.value = "";
  renderizarListaUsuariosAdminUI();
  document.getElementById("modalAdminUsuarios").style.display = "flex";
}

function cerrarModalAdminUsuarios() {
  cancelarEdicionUsuarioAdmin();
  document.getElementById("modalAdminUsuarios").style.display = "none";
}

function cargarUsuarioEnFormularioAdmin(index) {
  const u = listaUsuarios[index];
  if (!u) return;

  _usuarioEditandoOriginal = u.usuario;
  _usuarioEditandoId = u.id || null;

  const inpUser = document.getElementById("txtAdminNuevoUser");
  const inpNombre = document.getElementById("txtAdminNuevoNombre");
  const inpPass = document.getElementById("txtAdminNuevoPass");
  const selRol = document.getElementById("selAdminNuevoRol");

  if (inpUser) inpUser.value = u.usuario || "";
  if (inpNombre) inpNombre.value = u.nombre || "";
  if (inpPass) inpPass.value = u.password || "";
  if (selRol) selRol.value = (u.rol === "editor") ? "editor" : "solicitante";

  const titulo = document.getElementById("tituloFormAdminUsuario");
  const badge = document.getElementById("badgeEditandoUsuario");
  const btnCancelar = document.getElementById("btnCancelarEdicionUsuario");
  const btnGuardar = document.getElementById("btnGuardarUsuarioAdmin");
  const box = document.getElementById("boxFormAdminUsuario");

  if (titulo) titulo.textContent = "✏️ Modificar Usuario Existente";
  if (badge) {
    badge.textContent = `Editando @${u.usuario}`;
    badge.style.display = "inline-block";
  }
  if (btnCancelar) btnCancelar.style.display = "inline-flex";
  if (btnGuardar) btnGuardar.textContent = "💾 Actualizar Usuario";
  if (box) box.style.borderColor = "rgba(255, 183, 77, 0.5)";

  if (inpNombre) inpNombre.focus();
}

function cancelarEdicionUsuarioAdmin() {
  _usuarioEditandoOriginal = null;
  _usuarioEditandoId = null;

  const inpUser = document.getElementById("txtAdminNuevoUser");
  const inpNombre = document.getElementById("txtAdminNuevoNombre");
  const inpPass = document.getElementById("txtAdminNuevoPass");
  const selRol = document.getElementById("selAdminNuevoRol");

  if (inpUser) inpUser.value = "";
  if (inpNombre) inpNombre.value = "";
  if (inpPass) inpPass.value = "";
  if (selRol) selRol.value = "solicitante";

  const titulo = document.getElementById("tituloFormAdminUsuario");
  const badge = document.getElementById("badgeEditandoUsuario");
  const btnCancelar = document.getElementById("btnCancelarEdicionUsuario");
  const btnGuardar = document.getElementById("btnGuardarUsuarioAdmin");
  const box = document.getElementById("boxFormAdminUsuario");

  if (titulo) titulo.textContent = "➕ Registrar / Modificar Usuario";
  if (badge) badge.style.display = "none";
  if (btnCancelar) btnCancelar.style.display = "none";
  if (btnGuardar) btnGuardar.textContent = "💾 Guardar Usuario";
  if (box) box.style.borderColor = "var(--card-border)";
}

function renderizarListaUsuariosAdminUI() {
  const container = document.getElementById("listaUsuariosAdminUI");
  if (!container) return;
  container.innerHTML = "";

  const filtro = (document.getElementById("txtBuscarUsuarioAdmin")?.value || "").trim().toLowerCase();

  let mostrados = 0;
  listaUsuarios.forEach((u, idx) => {
    if (!u || u.usuario === "__config_soporte__" || u.usuario === "__config_categorias__" || u.usuario === "__app_force_reload__") return;
    if (filtro) {
      const nMatch = String(u.nombre || "").toLowerCase().includes(filtro);
      const uMatch = String(u.usuario || "").toLowerCase().includes(filtro);
      if (!nMatch && !uMatch) return;
    }
    mostrados++;
    const nombreEsc = (typeof escapeHTML === "function") ? escapeHTML(u.nombre) : u.nombre;
    const userEsc = (typeof escapeHTML === "function") ? escapeHTML(u.usuario) : u.usuario;
    const passEsc = (typeof escapeHTML === "function") ? escapeHTML(u.password) : u.password;

    const item = document.createElement("div");
    item.style = "display: flex; justify-content: space-between; align-items: center; gap: 8px; padding: 8px 10px; border-bottom: 1px solid rgba(255,255,255,0.1); font-size: 0.85rem;";
    item.innerHTML = `
      <div style="min-width: 0;">
        <strong>${nombreEsc}</strong> <span style="color:#aaa;">(@${userEsc})</span>
        <div style="margin-top: 2px;"><span class="role-badge ${u.rol==='editor'?'role-editor':'role-reader'}" style="font-size:0.68rem;">${u.rol}</span> · Clave: <code style="color:#81c784;">${passEsc}</code></div>
      </div>
      <div style="display: flex; gap: 5px; flex-shrink: 0; align-items: center;">
        <button type="button" onclick="cargarUsuarioEnFormularioAdmin(${idx})" style="padding: 5px 9px; font-size: 0.75rem; border: 1px solid rgba(100, 181, 246, 0.45); background: rgba(33, 150, 243, 0.18); color: #90caf9; border-radius: 6px; cursor: pointer; font-weight: 600;" title="Editar usuario, nombre, clave o rol">✏️ Editar</button>
        <button type="button" onclick="cambiarRolUsuario('${u.usuario.replace(/'/g, "\\'")}', '${u.rol==='editor'?'solicitante':'editor'}')" style="padding: 5px 8px; font-size: 0.75rem; border: 1px solid #555; background: #2a2a3a; color: #fff; border-radius: 6px; cursor: pointer;">Hacer ${u.rol==='editor'?'Solicitante':'Editor'}</button>
        <button type="button" onclick="eliminarUsuarioAdmin(${idx})" style="padding: 5px 8px; font-size: 0.75rem; border: none; background: #d32f2f; color: #fff; border-radius: 6px; cursor: pointer;" title="Eliminar usuario">🗑️</button>
      </div>
    `;
    container.appendChild(item);
  });

  if (mostrados === 0) {
    container.innerHTML = `<div style="text-align: center; padding: 16px; color: var(--text-muted); font-size: 0.84rem;">No se encontraron usuarios con "${typeof escapeHTML === 'function' ? escapeHTML(filtro) : filtro}".</div>`;
  }
}

async function guardarUsuarioDesdeAdmin() {
  const user = document.getElementById("txtAdminNuevoUser").value.trim().toLowerCase();
  const nombre = document.getElementById("txtAdminNuevoNombre").value.trim();
  const pass = document.getElementById("txtAdminNuevoPass").value.trim();
  const rol = document.getElementById("selAdminNuevoRol").value;

  if (!user || !nombre || !pass) {
    notificar("warning", "Faltan Datos", "Ingresa usuario, nombre y contraseña.");
    return;
  }

  // Si estamos editando un usuario existente y cambió su username, evitar colisión con otro usuario distinto
  if (_usuarioEditandoOriginal && user !== _usuarioEditandoOriginal) {
    const colision = listaUsuarios.some(u => u.usuario === user);
    if (colision) {
      notificar("warning", "Usuario en uso", `Ya existe otro registro con el usuario <strong>@${typeof escapeHTML === 'function' ? escapeHTML(user) : user}</strong>.`);
      return;
    }
  }

  let idx = -1;
  if (_usuarioEditandoOriginal) {
    idx = listaUsuarios.findIndex(u => u.usuario === _usuarioEditandoOriginal);
  }
  if (idx === -1) {
    idx = listaUsuarios.findIndex(u => u.usuario === user);
  }

  const usuarioAnterior = _usuarioEditandoOriginal || user;
  const idOriginal = (idx !== -1 && listaUsuarios[idx].id) ? listaUsuarios[idx].id : _usuarioEditandoId;

  if (idx !== -1) {
    listaUsuarios[idx].usuario = user;
    listaUsuarios[idx].nombre = nombre;
    listaUsuarios[idx].password = pass;
    listaUsuarios[idx].rol = rol;
  } else {
    listaUsuarios.push({ usuario: user, nombre: nombre, password: pass, rol: rol, activo: true });
  }

  if (supabaseClient) {
    try {
      if (_usuarioEditandoOriginal && user !== _usuarioEditandoOriginal) {
        if (idOriginal) {
          await supabaseClient.from("usuarios_permisos").update({
            usuario: user,
            nombre: nombre,
            password: pass,
            rol: rol,
            activo: true
          }).eq("id", idOriginal);
        } else {
          await supabaseClient.from("usuarios_permisos").update({
            usuario: user,
            nombre: nombre,
            password: pass,
            rol: rol,
            activo: true
          }).eq("usuario", _usuarioEditandoOriginal);
        }
      } else {
        await supabaseClient.from("usuarios_permisos").upsert({
          usuario: user,
          nombre: nombre,
          password: pass,
          rol: rol,
          activo: true
        }, { onConflict: "usuario" });
      }
    } catch (err) {
      console.warn("Error guardando usuario en Supabase:", err);
    }
  }

  // Actualizar sesión activa si el usuario editado es quien está logueado
  if (usuarioLogueado && (usuarioLogueado.usuario === usuarioAnterior || usuarioLogueado.usuario === user)) {
    usuarioLogueado.usuario = user;
    usuarioLogueado.nombre = nombre;
    usuarioLogueado.password = pass;
    usuarioLogueado.rol = rol;
    guardarAuthLocalSeguro(STORAGE_KEY_AUTH, usuarioLogueado);
  }

  guardarAuthLocalSeguro(STORAGE_KEY_USERS, listaUsuarios);
  guardarAuthLocalSeguro(STORAGE_KEY_USERS_V6, listaUsuarios);
  cancelarEdicionUsuarioAdmin();
  renderizarListaUsuariosAdminUI();
  actualizarUIUsuario();

  notificar("success", "Usuario Guardado", `Se actualizaron las credenciales de: <strong>${typeof escapeHTML === 'function' ? escapeHTML(nombre) : nombre}</strong>.`);
}

async function cambiarRolUsuario(usuario, nuevoRol) {
  const item = listaUsuarios.find(u => u.usuario === usuario);
  if (item) {
    item.rol = nuevoRol;
    if (supabaseClient) {
      await supabaseClient.from("usuarios_permisos").update({ rol: nuevoRol }).eq("usuario", usuario);
    }
    guardarAuthLocalSeguro(STORAGE_KEY_USERS, listaUsuarios);
    guardarAuthLocalSeguro(STORAGE_KEY_USERS_V6, listaUsuarios);
    renderizarListaUsuariosAdminUI();
    actualizarUIUsuario();
    notificar("info", "Rol Actualizado", `@${usuario} ahora es <strong>${nuevoRol}</strong>.`);
  }
}

async function eliminarUsuarioAdmin(index) {
  const u = listaUsuarios[index];
  if (!u) return;
  if (usuarioLogueado && u.usuario === usuarioLogueado.usuario) {
    notificar("error", "Acción Bloqueada", "No puedes eliminar tu propio usuario activo.");
    return;
  }
  const confirmar = (typeof mostrarModalConfirmacion === "function")
    ? await mostrarModalConfirmacion({
        titulo: "Confirmar eliminación de usuario",
        subtitulo: "Esta acción es irreversible",
        mensaje: `¿Estás seguro de que deseas eliminar al usuario <strong>@${typeof escapeHTML === 'function' ? escapeHTML(u.usuario) : u.usuario}</strong> (${typeof escapeHTML === 'function' ? escapeHTML(u.nombre) : u.nombre})? Se borrará permanentemente de la base de datos.`,
        textoConfirmar: "Sí, eliminar",
        textoCancelar: "Cancelar"
      })
    : confirm(`¿Estás seguro de que deseas eliminar al usuario @${u.usuario} (${u.nombre})?`);
  if (!confirmar) return;

  if (_usuarioEditandoOriginal === u.usuario) {
    cancelarEdicionUsuarioAdmin();
  }
  if (supabaseClient) {
    await supabaseClient.from("usuarios_permisos").delete().eq("usuario", u.usuario);
  }
  listaUsuarios.splice(index, 1);
  guardarAuthLocalSeguro(STORAGE_KEY_USERS, listaUsuarios);
  guardarAuthLocalSeguro(STORAGE_KEY_USERS_V6, listaUsuarios);
  renderizarListaUsuariosAdminUI();
  notificar("info", "Usuario Eliminado", `Se borró la cuenta de @${u.usuario}.`);
}

// ==========================================
// ACTUALIZACIÓN FORZADA GLOBAL (SOLO ADMIN)
// ==========================================
async function forzarActualizacionGlobal() {
  if (!esAdmin()) {
    notificar("error", "Acceso Denegado", "Solo el usuario administrador (@cristofer.mora) puede forzar la actualización global.");
    return;
  }

  const confirmar = (typeof mostrarModalConfirmacion === "function")
    ? await mostrarModalConfirmacion({
        tipo: "warning",
        icono: "🚀",
        titulo: "Forzar actualización a todos",
        subtitulo: "Acción global inmediata",
        mensaje: "Se enviará una señal en tiempo real a todos los usuarios conectados para recargar su página sin caché y aplicar el código más reciente. ¿Deseas continuar?",
        textoConfirmar: "Sí, actualizar a todos",
        textoCancelar: "Cancelar"
      })
    : confirm("¿Deseas forzar la actualización inmediata del código para todos los usuarios conectados?");

  if (!confirmar) return;

  const token = String(Date.now());
  try {
    if (typeof STORAGE_KEY_RELOAD_TOKEN !== "undefined") {
      localStorage.setItem(STORAGE_KEY_RELOAD_TOKEN, token);
    }
  } catch (e) {}

  let enviadoRealtime = false;
  if (typeof canalRealtime !== "undefined" && canalRealtime) {
    try {
      await canalRealtime.send({
        type: "broadcast",
        event: "force_app_reload",
        payload: { token: token, por: usuarioLogueado.usuario }
      });
      enviadoRealtime = true;
    } catch (e) {
      console.warn("Error enviando broadcast force_app_reload:", e);
    }
  }

  if (supabaseClient) {
    try {
      await supabaseClient.from("usuarios_permisos").upsert({
        usuario: "__app_force_reload__",
        nombre: token,
        password: "__locked_system_config__",
        rol: "solicitante",
        activo: false
      }, { onConflict: "usuario" });
    } catch (e) {
      console.warn("Error guardando token __app_force_reload__ en Supabase:", e);
    }
  }

  notificar(
    "success",
    "🚀 Actualización Enviada",
    enviadoRealtime
      ? "Se notificó a todas las sesiones activas. Tu pantalla también se recargará en 2 segundos..."
      : "Token de actualización guardado. Tu pantalla se recargará en 2 segundos..."
  );

  setTimeout(() => {
    if (typeof recargarPaginaSinCache === "function") {
      recargarPaginaSinCache(token);
    } else {
      window.location.reload();
    }
  }, 1800);
}
