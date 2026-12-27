// MesComptes pour Windows : un petit serveur local (127.0.0.1) qui sert l'interface (dossier web/)
// et lit / enregistre le fichier MesComptes-donnees.json. La fenêtre est une fenêtre Edge (ou Chrome) en mode « application ».
//
// Programme réécrit le 27/12/2026 à l'identique de l'ancien MesComptes.exe (sources Go perdues) :
// mêmes adresses /api, mêmes fichiers, mêmes emplacements, mêmes messages.
package main

import (
	"crypto/sha1"
	"embed"
	"encoding/json"
	"flag"
	"fmt"
	"io"
	"io/fs"
	"net"
	"net/http"
	"os"
	"os/exec"
	"path/filepath"
	"sort"
	"strconv"
	"strings"
	"sync"
	"sync/atomic"
	"time"
)

//go:embed web
var webFS embed.FS

// Données de départ d'un fichier neuf (catégories seulement, aucune donnée personnelle).
//
//go:embed seed.json
var graine []byte

const nomFichier = "MesComptes-donnees.json"

var (
	verrou     sync.Mutex // accès au fichier de données (lecture / écriture / changement d'emplacement)
	verrouEcr  sync.Mutex // une seule écriture à la fois
	fichier    string     // chemin complet du fichier de données
	aChoisir   bool       // aucun fichier trouvé : l'interface affiche l'écran « Où sont rangés vos comptes ? »
	sansFenetre bool

	clients      int32 // fenêtres ouvertes (connexions /api/alive)
	dejaConnecte int32 // une fenêtre s'est déjà connectée
	occupe       int32 // mode sans fenêtre : ne jamais s'arrêter tout seul
	bye          int32 // la fenêtre a signalé sa fermeture
	dernier      int64 // dernière déconnexion (millisecondes Unix)
)

func dossier() string { verrou.Lock(); defer verrou.Unlock(); return filepath.Dir(fichier) }
func cheminFichier() string { verrou.Lock(); defer verrou.Unlock(); return fichier }

// choisirDossier : où sont les données au démarrage.
// 1) le fichier retenu (emplacement.txt)  2) mode portable : à côté du .exe  3) AppData\MesComptes
// 4) rien trouvé : l'utilisateur choisira (écran d'accueil).
func choisirDossier() (string, bool) {
	if b, err := os.ReadFile(fichierPointeur()); err == nil {
		if c := strings.TrimSpace(string(b)); c != "" {
			if _, err := os.Stat(c); err == nil {
				return c, true
			}
		}
	}
	if exe, err := os.Executable(); err == nil {
		p := filepath.Join(filepath.Dir(exe), nomFichier)
		if _, err := os.Stat(p); err == nil {
			return p, true
		}
	}
	base, err := os.UserConfigDir()
	if err != nil {
		base, _ = os.UserHomeDir()
	}
	p := filepath.Join(base, "MesComptes", nomFichier)
	if _, err := os.Stat(p); err == nil {
		return p, true
	}
	if c := lireEmplacement(); c != "" {
		return c, false
	}
	return p, false
}

// empreinte : identifiant du contenu actuel du fichier (pour détecter une modification faite ailleurs)
func empreinte(chemin string) string {
	b, err := os.ReadFile(chemin)
	if err != nil {
		return ""
	}
	return fmt.Sprintf("%x", sha1.Sum(b))
}

func lireDonnees(chemin string) ([]byte, bool) {
	b, err := os.ReadFile(chemin)
	if err != nil || !json.Valid(b) {
		return nil, false
	}
	return b, true
}

// sauvegardeDuJour : une copie par jour dans le sous-dossier Sauvegardes, 30 gardées
func sauvegardeDuJour(dir string, contenu []byte) {
	sauv := filepath.Join(dir, "Sauvegardes")
	f := filepath.Join(sauv, "MesComptes-"+time.Now().Format("2006-01-02")+".json")
	if _, err := os.Stat(f); err == nil {
		return
	}
	if err := os.MkdirAll(sauv, 0o755); err != nil {
		return
	}
	if err := os.WriteFile(f, contenu, 0o644); err != nil {
		return
	}
	l, _ := filepath.Glob(filepath.Join(sauv, "MesComptes-*.json"))
	sort.Strings(l)
	if len(l) > 30 {
		for _, x := range l[:len(l)-30] {
			os.Remove(x)
		}
	}
}

// ecrireDonnees : avant d'écrire, la version précédente est gardée (une fois par jour), puis écriture sûre (.tmp puis renommage)
func ecrireDonnees(chemin string, data []byte) error {
	verrouEcr.Lock()
	defer verrouEcr.Unlock()
	dir := filepath.Dir(chemin)
	if err := os.MkdirAll(dir, 0o755); err != nil {
		return err
	}
	if ancien, err := os.ReadFile(chemin); err == nil && len(ancien) > 0 {
		sauvegardeDuJour(dir, ancien)
	}
	tmp := chemin + ".tmp"
	if err := os.WriteFile(tmp, data, 0o644); err != nil {
		return err
	}
	if err := os.Rename(tmp, chemin); err != nil {
		os.Remove(tmp)
		return err
	}
	var x struct {
		OneDrive bool `json:"onedrive"`
	}
	if json.Unmarshal(data, &x) == nil && x.OneDrive {
		copieOneDrive(data)
	}
	return nil
}

// ---------- OneDrive ----------
func dossierOneDrive() string {
	for _, v := range []string{"OneDrive", "OneDriveConsumer", "OneDriveCommercial"} {
		if p := os.Getenv(v); p != "" {
			if st, err := os.Stat(p); err == nil && st.IsDir() {
				return p
			}
		}
	}
	if h, err := os.UserHomeDir(); err == nil {
		p := filepath.Join(h, "OneDrive")
		if st, err := os.Stat(p); err == nil && st.IsDir() {
			return p
		}
	}
	return ""
}

// dossierCopie : OneDrive\MesComptes (copie de secours)
func dossierCopie() string {
	od := dossierOneDrive()
	if od == "" {
		return ""
	}
	return filepath.Join(od, "MesComptes")
}

// dejaDansOneDrive : les données sont déjà dans OneDrive\MesComptes : rien à copier
func dejaDansOneDrive() bool {
	dc := dossierCopie()
	return dc != "" && strings.EqualFold(filepath.Clean(dc), filepath.Clean(dossier()))
}

func copieOneDrive(data []byte) error {
	dc := dossierCopie()
	if dc == "" {
		return fmt.Errorf("OneDrive introuvable")
	}
	if dejaDansOneDrive() {
		return nil
	}
	if err := os.MkdirAll(filepath.Join(dc, "Sauvegardes"), 0o755); err != nil {
		return err
	}
	f := filepath.Join(dc, nomFichier)
	if err := os.WriteFile(f+".tmp", data, 0o644); err != nil {
		return err
	}
	if err := os.Rename(f+".tmp", f); err != nil {
		os.Remove(f + ".tmp")
		return err
	}
	sauvegardeDuJour(dc, data)
	return nil
}

func etatOneDrive(w http.ResponseWriter, erreur string) {
	dc := dossierCopie()
	derniere := ""
	if dc != "" {
		if st, err := os.Stat(filepath.Join(dc, nomFichier)); err == nil {
			derniere = st.ModTime().Format("2006-01-02T15:04:05")
		}
	}
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	json.NewEncoder(w).Encode(map[string]any{"dispo": dc != "", "dossier": dc, "derniere": derniere, "erreur": erreur, "memeDossier": dejaDansOneDrive()})
}

// ---------- Sécurité : seules les pages de ce PC peuvent parler au programme ----------
func hoteLocal(r *http.Request) bool {
	h := r.Host
	if i := strings.LastIndex(h, ":"); i >= 0 {
		h = h[:i]
	}
	if h != "127.0.0.1" && h != "localhost" {
		return false
	}
	if o := r.Header.Get("Origin"); o != "" && !strings.HasPrefix(o, "http://127.0.0.1:") && !strings.HasPrefix(o, "http://localhost:") {
		return false
	}
	return true
}

func routes() http.Handler {
	mux := http.NewServeMux()
	sub, _ := fs.Sub(webFS, "web")
	fsrv := http.FileServer(http.FS(sub))
	mux.HandleFunc("/", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Cache-Control", "no-store")
		fsrv.ServeHTTP(w, r)
	})
	mux.HandleFunc("/api/ping", func(w http.ResponseWriter, r *http.Request) { io.WriteString(w, "mescomptes-1") })
	mux.HandleFunc("/api/version", func(w http.ResponseWriter, r *http.Request) { io.WriteString(w, versionWeb()) })
	mux.HandleFunc("/api/quitter", func(w http.ResponseWriter, r *http.Request) {
		if r.Method != "POST" {
			http.Error(w, "méthode", http.StatusMethodNotAllowed)
			return
		}
		io.WriteString(w, "ok")
		go func() { time.Sleep(150 * time.Millisecond); os.Exit(0) }()
	})
	mux.HandleFunc("/api/data", func(w http.ResponseWriter, r *http.Request) {
		switch r.Method {
		case "GET", "HEAD":
			w.Header().Set("Content-Type", "application/json; charset=utf-8")
			verrou.Lock()
			f, choisir := fichier, aChoisir
			verrou.Unlock()
			_, err := os.Stat(f)
			premiere := err != nil
			fmt.Fprintf(w, `{"chemin":%s,"premiere":%t,"choisir":%t,"graine":"%x","stamp":%s,"data":`, jsonTexte(f), premiere, choisir, sha1.Sum(graine), jsonTexte(empreinte(f)))
			if b, ok := lireDonnees(f); ok {
				w.Write(b)
			} else {
				w.Write(graine)
			}
			io.WriteString(w, "}")
		case "POST":
			b, err := io.ReadAll(http.MaxBytesReader(w, r.Body, 64<<20))
			if err != nil || !json.Valid(b) {
				http.Error(w, "données invalides", http.StatusBadRequest)
				return
			}
			verrou.Lock()
			defer verrou.Unlock()
			if s := r.Header.Get("X-Stamp"); s != "" && s != empreinte(fichier) {
				http.Error(w, "conflit", http.StatusConflict)
				return
			}
			if err := ecrireDonnees(fichier, b); err != nil {
				http.Error(w, err.Error(), http.StatusInternalServerError)
				return
			}
			w.Header().Set("Content-Type", "application/json; charset=utf-8")
			fmt.Fprintf(w, `{"stamp":%s}`, jsonTexte(empreinte(fichier)))
		default:
			http.Error(w, "méthode", http.StatusMethodNotAllowed)
		}
	})
	routesEmplacement(mux)
	routesExplorateur(mux)
	mux.HandleFunc("/api/stamp", func(w http.ResponseWriter, r *http.Request) { io.WriteString(w, empreinte(cheminFichier())) })
	mux.HandleFunc("/api/onedrive", func(w http.ResponseWriter, r *http.Request) {
		switch r.Method {
		case "GET":
			etatOneDrive(w, "")
		case "POST":
			verrou.Lock()
			b, ok := lireDonnees(fichier)
			var err error
			if ok {
				err = copieOneDrive(b)
			} else {
				err = fmt.Errorf("lecture impossible")
			}
			verrou.Unlock()
			msg := ""
			if err != nil {
				msg = err.Error()
			}
			etatOneDrive(w, msg)
		default:
			http.Error(w, "méthode", http.StatusMethodNotAllowed)
		}
	})
	mux.HandleFunc("/api/onedrive/ouvrir", func(w http.ResponseWriter, r *http.Request) {
		if r.Method != "POST" {
			http.Error(w, "méthode", http.StatusMethodNotAllowed)
			return
		}
		dc := dossierCopie()
		if dc != "" {
			os.MkdirAll(dc, 0o755)
			exec.Command("explorer.exe", dc).Start()
		}
		io.WriteString(w, "ok")
	})
	mux.HandleFunc("/api/fond", routeFond)
	mux.HandleFunc("/api/graine", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json; charset=utf-8")
		w.Write(graine)
	})
	mux.HandleFunc("/api/import", func(w http.ResponseWriter, r *http.Request) {
		b, err := io.ReadAll(http.MaxBytesReader(w, r.Body, 64<<20))
		if err != nil {
			http.Error(w, "lecture impossible", http.StatusBadRequest)
			return
		}
		d, err := importXLSX(b)
		if err != nil {
			http.Error(w, err.Error(), http.StatusBadRequest)
			return
		}
		w.Header().Set("Content-Type", "application/json; charset=utf-8")
		json.NewEncoder(w).Encode(d)
	})
	mux.HandleFunc("/api/dossier", func(w http.ResponseWriter, r *http.Request) {
		if r.Method != "POST" {
			http.Error(w, "méthode", http.StatusMethodNotAllowed)
			return
		}
		d := dossier()
		os.MkdirAll(d, 0o755)
		exec.Command("explorer.exe", d).Start()
		io.WriteString(w, "ok")
	})
	mux.HandleFunc("/api/bye", func(w http.ResponseWriter, r *http.Request) {
		atomic.StoreInt32(&bye, 1)
		io.WriteString(w, "ok")
	})
	// Fenêtre ouverte : connexion permanente ; quand plus aucune fenêtre n'est connectée, le programme s'arrête
	mux.HandleFunc("/api/alive", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "text/event-stream")
		w.Header().Set("Cache-Control", "no-store")
		fl, _ := w.(http.Flusher)
		atomic.AddInt32(&clients, 1)
		atomic.StoreInt32(&dejaConnecte, 1)
		atomic.StoreInt32(&bye, 0)
		defer func() { atomic.StoreInt64(&dernier, time.Now().UnixMilli()); atomic.AddInt32(&clients, -1) }()
		t := time.NewTicker(20 * time.Second)
		defer t.Stop()
		io.WriteString(w, ": ok\n\n")
		if fl != nil {
			fl.Flush()
		}
		for {
			select {
			case <-r.Context().Done():
				return
			case <-t.C:
				if _, err := io.WriteString(w, ": ok\n\n"); err != nil {
					return
				}
				if fl != nil {
					fl.Flush()
				}
			}
		}
	})
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if !hoteLocal(r) {
			http.Error(w, "accès refusé", http.StatusForbidden)
			return
		}
		mux.ServeHTTP(w, r)
	})
}

// jsonTexte : chaîne au format JSON (chemins Windows avec \)
func jsonTexte(s string) string { b, _ := json.Marshal(s); return string(b) }

// ---------- Image de fond personnelle (fond-perso.jpg / .png / .webp, à côté des données) ----------
func routeFond(w http.ResponseWriter, r *http.Request) {
	d := dossier()
	existants := func() []string { l, _ := filepath.Glob(filepath.Join(d, "fond-perso.*")); return l }
	switch r.Method {
	case "GET", "HEAD":
		l := existants()
		if len(l) == 0 {
			http.Error(w, "404 page not found", http.StatusNotFound)
			return
		}
		w.Header().Set("Cache-Control", "no-store")
		http.ServeFile(w, r, l[0])
	case "POST":
		ext := ""
		switch r.Header.Get("Content-Type") {
		case "image/jpeg":
			ext = ".jpg"
		case "image/png":
			ext = ".png"
		case "image/webp":
			ext = ".webp"
		default:
			http.Error(w, "format d'image non pris en charge (JPEG, PNG ou WebP)", http.StatusBadRequest)
			return
		}
		b, err := io.ReadAll(http.MaxBytesReader(w, r.Body, 25<<20))
		if err != nil || len(b) == 0 {
			http.Error(w, "image illisible", http.StatusBadRequest)
			return
		}
		os.MkdirAll(d, 0o755)
		for _, x := range existants() {
			os.Remove(x)
		}
		if err := os.WriteFile(filepath.Join(d, "fond-perso"+ext), b, 0o644); err != nil {
			http.Error(w, err.Error(), http.StatusInternalServerError)
			return
		}
		io.WriteString(w, "ok")
	case "DELETE":
		for _, x := range existants() {
			os.Remove(x)
		}
		io.WriteString(w, "ok")
	default:
		http.Error(w, "méthode", http.StatusMethodNotAllowed)
	}
}

func existe(p string) bool { _, err := os.Stat(p); return err == nil }

// ouvrirFenetre : Edge (ou Chrome) en mode application, avec son propre profil ; sinon le navigateur par défaut
func ouvrirFenetre(url string) {
	var navs []string
	for _, v := range []string{"ProgramFiles(x86)", "ProgramFiles", "LOCALAPPDATA"} {
		if b := os.Getenv(v); b != "" {
			navs = append(navs, filepath.Join(b, "Microsoft", "Edge", "Application", "msedge.exe"))
		}
	}
	for _, v := range []string{"ProgramFiles(x86)", "ProgramFiles", "LOCALAPPDATA"} {
		if b := os.Getenv(v); b != "" {
			navs = append(navs, filepath.Join(b, "Google", "Chrome", "Application", "chrome.exe"))
		}
	}
	for _, n := range navs {
		if !existe(n) {
			continue
		}
		args := []string{"--app=" + url, "--no-first-run", "--no-default-browser-check", "--start-maximized"}
		if c, err := os.UserCacheDir(); err == nil {
			args = append(args, "--user-data-dir="+filepath.Join(c, "MesComptes", "fenetre"))
		}
		cmd := exec.Command(n, args...)
		if err := cmd.Start(); err == nil {
			go cmd.Wait()
			go agrandir()
			return
		}
	}
	if err := exec.Command("rundll32", "url.dll,FileProtocolHandler", url).Start(); err != nil {
		alerte("Impossible d'ouvrir le navigateur. Ouvrez cette adresse à la main : "+url, "MesComptes")
	}
}

// versionWeb : empreinte de l'interface embarquée (sert à reconnaître une ancienne version déjà ouverte)
func versionWeb() string {
	h := sha1.New()
	fs.WalkDir(webFS, "web", func(p string, d fs.DirEntry, err error) error {
		if err != nil || d.IsDir() {
			return nil
		}
		b, _ := webFS.ReadFile(p)
		io.WriteString(h, p)
		h.Write(b)
		return nil
	})
	return fmt.Sprintf("%x", h.Sum(nil))
}

var clientCourt = &http.Client{Timeout: 700 * time.Millisecond}

func dejaLance(port int) bool {
	r, err := clientCourt.Get(fmt.Sprintf("http://127.0.0.1:%d/api/ping", port))
	if err != nil {
		return false
	}
	defer r.Body.Close()
	b, _ := io.ReadAll(r.Body)
	return string(b) == "mescomptes-1"
}

// remplacerAncienne : une autre version est ouverte : on lui demande de s'arrêter
func remplacerAncienne(port int) bool {
	r, err := clientCourt.Post(fmt.Sprintf("http://127.0.0.1:%d/api/quitter", port), "text/plain", nil)
	if err == nil {
		r.Body.Close()
	}
	for i := 0; i < 20; i++ {
		time.Sleep(250 * time.Millisecond)
		if !dejaLance(port) {
			return true
		}
	}
	return false
}

func main() {
	convertir := flag.String("convert", "", "convertit un classeur .xlsx en données JSON (sortie standard)")
	port := flag.Int("port", 47615, "port local à utiliser")
	flag.BoolVar(&sansFenetre, "sans-fenetre", false, "ne pas ouvrir de fenêtre")
	donnees := flag.String("donnees", "", "dossier des données")
	flag.Parse()

	if *convertir != "" {
		b, err := os.ReadFile(*convertir)
		if err == nil {
			var d *Donnees
			if d, err = importXLSX(b); err == nil {
				enc := json.NewEncoder(os.Stdout)
				enc.SetIndent("", " ")
				enc.Encode(d)
				return
			}
		}
		fmt.Fprintln(os.Stderr, err)
		os.Exit(1)
	}

	f, trouve := choisirDossier()
	if *donnees != "" {
		f, trouve = filepath.Join(*donnees, nomFichier), true
	}
	fichier, aChoisir = f, !trouve

	if !sansFenetre && dejaLance(*port) {
		url := fmt.Sprintf("http://127.0.0.1:%d/", *port)
		v := ""
		if r, err := clientCourt.Get(fmt.Sprintf("http://127.0.0.1:%d/api/version", *port)); err == nil {
			b, _ := io.ReadAll(r.Body)
			r.Body.Close()
			v = string(b)
		}
		if v == versionWeb() {
			ouvrirFenetre(url) // déjà ouvert : on rouvre simplement sa fenêtre
			return
		}
		if !remplacerAncienne(*port) {
			alerte("Une ancienne version de MesComptes est encore ouverte.\n\nFermez sa fenêtre (ou redémarrez le PC), puis relancez MesComptes pour ouvrir la nouvelle version.", "MesComptes")
			return
		}
	}

	ln, err := net.Listen("tcp", fmt.Sprintf("127.0.0.1:%d", *port))
	if err != nil {
		if ln, err = net.Listen("tcp", "127.0.0.1:0"); err != nil {
			alerte("Impossible de démarrer MesComptes : "+err.Error(), "MesComptes")
			os.Exit(1)
		}
	}
	p := ln.Addr().(*net.TCPAddr).Port
	url := "http://127.0.0.1:" + strconv.Itoa(p) + "/"
	fmt.Fprintln(os.Stdout, url)
	debut := time.Now()
	if sansFenetre {
		atomic.StoreInt32(&occupe, 1)
	} else {
		ouvrirFenetre(url)
	}
	// Arrêt automatique : fenêtre fermée depuis 5 s, ou jamais ouverte après 3 min
	go func() {
		t := time.NewTicker(time.Second)
		for range t.C {
			if atomic.LoadInt32(&clients) > 0 {
				continue
			}
			if atomic.LoadInt32(&dejaConnecte) != 0 {
				if time.Since(time.UnixMilli(atomic.LoadInt64(&dernier))) > 5*time.Second && (atomic.LoadInt32(&bye) != 0 || atomic.LoadInt32(&occupe) == 0) {
					os.Exit(0)
				}
			} else if time.Since(debut) > 180*time.Second && atomic.LoadInt32(&occupe) == 0 {
				os.Exit(0)
			}
		}
	}()
	if err := http.Serve(ln, routes()); err != nil {
		alerte(err.Error(), "MesComptes")
	}
}
