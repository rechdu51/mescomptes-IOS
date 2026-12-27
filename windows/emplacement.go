package main

// Emplacement du fichier de données : retenu dans emplacement.txt, choisi à l'écran d'accueil,
// recherche des fichiers existants, création / déplacement vers OneDrive, Google Drive ou un dossier.

import (
	"encoding/json"
	"io/fs"
	"net/http"
	"os"
	"path/filepath"
	"sort"
	"strings"
	"time"
)

// fichierPointeur : %APPDATA%\MesComptes\emplacement.txt (contient le chemin du fichier de données)
func fichierPointeur() string {
	base, err := os.UserConfigDir()
	if err != nil {
		base, _ = os.UserHomeDir()
	}
	return filepath.Join(base, "MesComptes", "emplacement.txt")
}

// lireEmplacement : chemin du fichier retenu (même s'il n'existe plus), ou ""
func lireEmplacement() string {
	b, err := os.ReadFile(fichierPointeur())
	if err != nil {
		return ""
	}
	return strings.TrimSpace(string(b))
}

func retenirEmplacement(chemin string) error {
	p := fichierPointeur()
	if err := os.MkdirAll(filepath.Dir(p), 0o755); err != nil {
		return err
	}
	return os.WriteFile(p, []byte(chemin), 0o644)
}

type trouve struct {
	Chemin string `json:"chemin"`
	Modif  string `json:"modif"`
	Ops    int    `json:"ops"`
	quand  time.Time
}

// chercherDonnees : fichiers MesComptes-donnees.json présents sur le PC (OneDrive, Google Drive, Documents, Bureau, Téléchargements, AppData)
func chercherDonnees() []trouve {
	var racines []string
	if od := dossierOneDrive(); od != "" {
		racines = append(racines, od)
	}
	for l := 'C'; l <= 'Z'; l++ {
		for _, n := range []string{"Mon Drive", "My Drive"} {
			p := string(l) + ":\\" + n
			if existe(p) {
				racines = append(racines, p)
			}
		}
	}
	if h, err := os.UserHomeDir(); err == nil {
		for _, n := range []string{"Mon Drive", "My Drive"} {
			p := filepath.Join(h, "Google Drive", n)
			if existe(p) {
				racines = append(racines, p)
			}
		}
		for _, n := range []string{"Documents", "Desktop", "Bureau", "Downloads", "Téléchargements"} {
			p := filepath.Join(h, n)
			if existe(p) {
				racines = append(racines, p)
			}
		}
	}
	if c, err := os.UserConfigDir(); err == nil {
		p := filepath.Join(c, "MesComptes")
		if existe(p) {
			racines = append(racines, p)
		}
	}
	limite := time.Now().Add(4 * time.Second)
	vus := map[string]bool{}
	var res []trouve
	for _, r := range racines {
		r = filepath.Clean(r)
		prof := strings.Count(r, string(filepath.Separator))
		filepath.WalkDir(r, func(p string, d fs.DirEntry, err error) error {
			if time.Now().After(limite) {
				return filepath.SkipAll
			}
			if err != nil {
				if d != nil && d.IsDir() {
					return filepath.SkipDir
				}
				return nil
			}
			if d.IsDir() {
				if strings.Count(p, string(filepath.Separator))-prof >= 3 && p != r {
					return filepath.SkipDir
				}
				return nil
			}
			if !strings.EqualFold(d.Name(), nomFichier) {
				return nil
			}
			cle := strings.ToLower(filepath.Clean(p))
			if vus[cle] {
				return nil
			}
			vus[cle] = true
			st, err := os.Stat(p)
			if err != nil {
				return nil
			}
			t := trouve{Chemin: p, Modif: st.ModTime().Format("02/01/2006 15:04"), Ops: -1, quand: st.ModTime()}
			if b, err := os.ReadFile(p); err == nil {
				var x struct {
					Ops []json.RawMessage `json:"ops"`
				}
				if json.Unmarshal(b, &x) == nil {
					t.Ops = len(x.Ops)
				}
			}
			res = append(res, t)
			return nil
		})
	}
	sort.Slice(res, func(i, j int) bool { return res[i].quand.After(res[j].quand) })
	if res == nil {
		res = []trouve{}
	}
	return res
}

// etatStockage : pour l'écran « Où ranger vos comptes ? » (Google Drive / OneDrive)
func etatStockage(dossierBase, actuel string) map[string]any {
	if dossierBase == "" {
		return map[string]any{"dispo": false}
	}
	cible := filepath.Join(dossierBase, "MesComptes", nomFichier)
	_, err := os.Stat(cible)
	ici := strings.HasPrefix(strings.ToLower(filepath.Clean(actuel)), strings.ToLower(filepath.Clean(dossierBase))+"\\")
	return map[string]any{"dispo": true, "dossier": dossierBase, "cible": cible, "existe": err == nil, "ici": ici}
}

func envoyerJSON(w http.ResponseWriter, v any) {
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	json.NewEncoder(w).Encode(v)
}

func routesEmplacement(mux *http.ServeMux) {
	mux.HandleFunc("/api/stockages", func(w http.ResponseWriter, r *http.Request) {
		a := cheminFichier()
		envoyerJSON(w, map[string]any{"actuel": a, "google": etatStockage(dossierGoogleDrive(), a), "onedrive": etatStockage(dossierOneDrive(), a)})
	})
	mux.HandleFunc("/api/emplacements", func(w http.ResponseWriter, r *http.Request) {
		od := dossierOneDrive()
		envoyerJSON(w, map[string]any{"actuel": cheminFichier(), "onedrive": od, "trouves": chercherDonnees()})
	})
	// Fenêtre Windows « Ouvrir » (fichier) ou « Parcourir » (dossier)
	mux.HandleFunc("/api/parcourir", func(w http.ResponseWriter, r *http.Request) {
		q := r.URL.Query()
		if q.Get("dossier") != "" {
			envoyerJSON(w, map[string]any{"chemin": choisirDossierWindows(q.Get("titre"))})
			return
		}
		envoyerJSON(w, map[string]any{"chemin": choisirFichierWindows()})
	})
	mux.HandleFunc("/api/emplacement", func(w http.ResponseWriter, r *http.Request) {
		if r.Method != "POST" {
			http.Error(w, "méthode", http.StatusMethodNotAllowed)
			return
		}
		var req struct {
			Action string `json:"action"`
			Chemin string `json:"chemin"`
			Ou     string `json:"ou"`
		}
		if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
			http.Error(w, "requête illisible", http.StatusBadRequest)
			return
		}
		const dejaLa = "Ce dossier contient déjà un fichier MesComptes-donnees.json. Pour l’utiliser, choisissez « Ouvrir un autre fichier… »."
		var nouveau string
		switch req.Action {
		case "creer":
			var dir string
			switch req.Ou {
			case "onedrive":
				if od := dossierOneDrive(); od != "" {
					dir = filepath.Join(od, "MesComptes")
				}
			case "pc":
				base, err := os.UserConfigDir()
				if err != nil {
					base, _ = os.UserHomeDir()
				}
				dir = filepath.Join(base, "MesComptes")
			default:
				dir = strings.TrimSpace(req.Chemin)
			}
			if dir == "" {
				http.Error(w, "Aucun dossier choisi.", http.StatusBadRequest)
				return
			}
			nouveau = filepath.Join(dir, nomFichier)
			if existe(nouveau) {
				http.Error(w, dejaLa, http.StatusConflict)
				return
			}
			// Fichier neuf : les données actuelles si elles existent, sinon le fichier de départ
			contenu := graine
			if b, ok := lireDonnees(cheminFichier()); ok {
				contenu = b
			}
			if err := os.MkdirAll(dir, 0o755); err != nil {
				http.Error(w, "Impossible d’écrire dans ce dossier : "+err.Error(), http.StatusInternalServerError)
				return
			}
			if err := os.WriteFile(nouveau, contenu, 0o644); err != nil {
				http.Error(w, "Impossible d’écrire dans ce dossier : "+err.Error(), http.StatusInternalServerError)
				return
			}
		case "utiliser":
			nouveau = strings.TrimSpace(req.Chemin)
			if _, ok := lireDonnees(nouveau); !ok || nouveau == "" {
				http.Error(w, "Ce fichier est introuvable ou n’est pas une sauvegarde MesComptes.", http.StatusBadRequest)
				return
			}
		case "deplacer":
			dir := strings.TrimSpace(req.Chemin)
			if dir == "" {
				http.Error(w, "Aucun dossier choisi.", http.StatusBadRequest)
				return
			}
			nouveau = filepath.Join(dir, nomFichier)
			if strings.EqualFold(filepath.Clean(nouveau), filepath.Clean(cheminFichier())) {
				envoyerJSON(w, map[string]any{"chemin": nouveau})
				return
			}
			if existe(nouveau) {
				http.Error(w, dejaLa, http.StatusConflict)
				return
			}
			verrou.Lock()
			b, err := os.ReadFile(fichier)
			verrou.Unlock()
			if err != nil {
				b = graine
			}
			if err := os.MkdirAll(dir, 0o755); err != nil {
				http.Error(w, "Impossible d’écrire dans ce dossier : "+err.Error(), http.StatusInternalServerError)
				return
			}
			if err := os.WriteFile(nouveau, b, 0o644); err != nil {
				http.Error(w, "Impossible d’écrire dans ce dossier : "+err.Error(), http.StatusInternalServerError)
				return
			}
		default:
			http.Error(w, "action inconnue", http.StatusBadRequest)
			return
		}
		verrou.Lock()
		fichier, aChoisir = nouveau, false
		verrou.Unlock()
		retenirEmplacement(nouveau)
		envoyerJSON(w, map[string]any{"chemin": nouveau})
	})
}

// dossierGoogleDrive : G:\Mon Drive (Google Drive pour ordinateur), ou l'ancien dossier ~\Google Drive
func dossierGoogleDrive() string {
	for l := 'C'; l <= 'Z'; l++ {
		for _, n := range []string{"Mon Drive", "My Drive"} {
			p := string(l) + ":\\" + n
			if st, err := os.Stat(p); err == nil && st.IsDir() {
				return p
			}
		}
	}
	if h, err := os.UserHomeDir(); err == nil {
		for _, n := range []string{"Mon Drive", "My Drive"} {
			p := filepath.Join(h, "Google Drive", n)
			if st, err := os.Stat(p); err == nil && st.IsDir() {
				return p
			}
		}
	}
	return ""
}
