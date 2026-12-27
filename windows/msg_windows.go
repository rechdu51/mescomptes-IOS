//go:build windows

package main

// Fonctions propres à Windows : message d'alerte, fenêtre agrandie au premier plan,
// boîtes « Ouvrir un fichier » et « Choisir un dossier ».

import (
	"os"
	"runtime"
	"strings"
	"syscall"
	"time"
	"unsafe"
)

var (
	user32   = syscall.NewLazyDLL("user32.dll")
	comdlg32 = syscall.NewLazyDLL("comdlg32.dll")
	shell32  = syscall.NewLazyDLL("shell32.dll")
	ole32    = syscall.NewLazyDLL("ole32.dll")

	pMessageBoxW         = user32.NewProc("MessageBoxW")
	pEnumWindows         = user32.NewProc("EnumWindows")
	pGetWindowTextW      = user32.NewProc("GetWindowTextW")
	pGetClassNameW       = user32.NewProc("GetClassNameW")
	pIsWindowVisible     = user32.NewProc("IsWindowVisible")
	pIsZoomed            = user32.NewProc("IsZoomed")
	pShowWindow          = user32.NewProc("ShowWindow")
	pSetForegroundWindow = user32.NewProc("SetForegroundWindow")
	pGetSystemMetrics    = user32.NewProc("GetSystemMetrics")
	pCreateWindowExW     = user32.NewProc("CreateWindowExW")
	pDestroyWindow       = user32.NewProc("DestroyWindow")
	pGetOpenFileNameW    = comdlg32.NewProc("GetOpenFileNameW")
	pSHBrowseForFolderW  = shell32.NewProc("SHBrowseForFolderW")
	pSHGetPathFromIDList = shell32.NewProc("SHGetPathFromIDListW")
	pOleInitialize       = ole32.NewProc("OleInitialize")
	pOleUninitialize     = ole32.NewProc("OleUninitialize")
	pCoTaskMemFree       = ole32.NewProc("CoTaskMemFree")
)

func u16(s string) *uint16 { p, _ := syscall.UTF16PtrFromString(s); return p }

// proprietaireDessus : petite fenêtre invisible « toujours au premier plan » pour que les boîtes s'affichent devant la fenêtre MesComptes
func proprietaireDessus() uintptr {
	const wsExTopmost, wsExToolwindow, wsPopup = 0x8, 0x80, 0x80000000
	cx, _, _ := pGetSystemMetrics.Call(0)
	cy, _, _ := pGetSystemMetrics.Call(1)
	h, _, _ := pCreateWindowExW.Call(wsExTopmost|wsExToolwindow, uintptr(unsafe.Pointer(u16("STATIC"))), uintptr(unsafe.Pointer(u16("MesComptes"))),
		wsPopup, cx/2, cy/3, 0, 0, 0, 0, 0, 0)
	return h
}

func alerte(msg, titre string) {
	runtime.LockOSThread()
	defer runtime.UnlockOSThread()
	h := proprietaireDessus()
	if h != 0 {
		defer pDestroyWindow.Call(h)
	}
	const mbOK, mbIconWarning, mbTopmost, mbSetForeground = 0, 0x30, 0x40000, 0x10000
	pMessageBoxW.Call(h, uintptr(unsafe.Pointer(u16(msg))), uintptr(unsafe.Pointer(u16(titre))), mbOK|mbIconWarning|mbTopmost|mbSetForeground)
}

// agrandir : la fenêtre MesComptes (Edge / Chrome en mode application) est mise en plein écran et au premier plan
func agrandir() {
	trouvee := uintptr(0)
	cb := syscall.NewCallback(func(h, _ uintptr) uintptr {
		if v, _, _ := pIsWindowVisible.Call(h); v == 0 {
			return 1
		}
		buf := make([]uint16, 256)
		pGetWindowTextW.Call(h, uintptr(unsafe.Pointer(&buf[0])), 256)
		titre := syscall.UTF16ToString(buf)
		cls := make([]uint16, 256)
		pGetClassNameW.Call(h, uintptr(unsafe.Pointer(&cls[0])), 256)
		if strings.HasPrefix(titre, "MesComptes") && strings.HasPrefix(syscall.UTF16ToString(cls), "Chrome_WidgetWin") {
			trouvee = h
			return 0
		}
		return 1
	})
	for i := 0; i < 40; i++ {
		time.Sleep(250 * time.Millisecond)
		trouvee = 0
		pEnumWindows.Call(cb, 0)
		if trouvee != 0 {
			if z, _, _ := pIsZoomed.Call(trouvee); z == 0 {
				pShowWindow.Call(trouvee, 3) // SW_MAXIMIZE
			}
			pSetForegroundWindow.Call(trouvee)
			return
		}
	}
}

type openFileName struct {
	lStructSize       uint32
	hwndOwner         uintptr
	hInstance         uintptr
	lpstrFilter       *uint16
	lpstrCustomFilter *uint16
	nMaxCustFilter    uint32
	nFilterIndex      uint32
	lpstrFile         *uint16
	nMaxFile          uint32
	lpstrFileTitle    *uint16
	nMaxFileTitle     uint32
	lpstrInitialDir   *uint16
	lpstrTitle        *uint16
	flags             uint32
	nFileOffset       uint16
	nFileExtension    uint16
	lpstrDefExt       *uint16
	lCustData         uintptr
	lpfnHook          uintptr
	lpTemplateName    *uint16
	pvReserved        uintptr
	dwReserved        uint32
	flagsEx           uint32
}

// choisirFichierWindows : boîte Windows « Choisir le fichier de vos comptes » (.json), qui s'ouvre sur Google Drive ou OneDrive
func choisirFichierWindows() string {
	runtime.LockOSThread()
	defer runtime.UnlockOSThread()
	pOleInitialize.Call(0)
	defer pOleUninitialize.Call()
	h := proprietaireDessus()
	if h != 0 {
		defer pDestroyWindow.Call(h)
	}
	filtre := utf16Multi("Données MesComptes (*.json)", "*.json", "Tous les fichiers", "*.*")
	buf := make([]uint16, 32768)
	depart := dossierGoogleDrive()
	if depart == "" {
		depart = dossierOneDrive()
	}
	o := openFileName{hwndOwner: h, lpstrFilter: &filtre[0], nFilterIndex: 1, lpstrFile: &buf[0], nMaxFile: uint32(len(buf)),
		lpstrTitle: u16("Choisir le fichier de vos comptes"), lpstrDefExt: u16("json"),
		flags: 0x80000 | 0x1000 | 0x800 | 0x8} // OFN_EXPLORER | FILEMUSTEXIST | PATHMUSTEXIST | NOCHANGEDIR
	if depart != "" {
		o.lpstrInitialDir = u16(depart)
	}
	o.lStructSize = uint32(unsafe.Sizeof(o))
	if r, _, _ := pGetOpenFileNameW.Call(uintptr(unsafe.Pointer(&o))); r == 0 {
		return ""
	}
	return syscall.UTF16ToString(buf)
}

func utf16Multi(parts ...string) []uint16 {
	var r []uint16
	for _, p := range parts {
		x, _ := syscall.UTF16FromString(p)
		r = append(r, x...)
	}
	return append(r, 0)
}

type browseInfo struct {
	hwndOwner      uintptr
	pidlRoot       uintptr
	pszDisplayName *uint16
	lpszTitle      *uint16
	ulFlags        uint32
	lpfn           uintptr
	lParam         uintptr
	iImage         int32
}

// choisirDossierWindows : boîte Windows « Rechercher un dossier »
func choisirDossierWindows(titre string) string {
	runtime.LockOSThread()
	defer runtime.UnlockOSThread()
	pOleInitialize.Call(0)
	defer pOleUninitialize.Call()
	h := proprietaireDessus()
	if h != 0 {
		defer pDestroyWindow.Call(h)
	}
	if titre == "" {
		titre = "Choisir un dossier"
	}
	nom := make([]uint16, 260)
	bi := browseInfo{hwndOwner: h, pszDisplayName: &nom[0], lpszTitle: u16(titre), ulFlags: 0x1 | 0x40} // RETURNONLYFSDIRS | NEWDIALOGSTYLE
	pidl, _, _ := pSHBrowseForFolderW.Call(uintptr(unsafe.Pointer(&bi)))
	if pidl == 0 {
		return ""
	}
	defer pCoTaskMemFree.Call(pidl)
	buf := make([]uint16, 32768)
	if r, _, _ := pSHGetPathFromIDList.Call(pidl, uintptr(unsafe.Pointer(&buf[0]))); r == 0 {
		return ""
	}
	return syscall.UTF16ToString(buf)
}

var _ = os.Getenv
