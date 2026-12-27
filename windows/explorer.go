package main

// Petit explorateur de fichiers intégré (choisir un dossier ou un fichier .json de sauvegarde)

import (
	"net/http"
	"os"
	"path/filepath"
	"sort"
	"strings"
)

type raccourci struct {
	Nom    string `json:"nom"`
	Chemin string `json:"chemin"`
}

func raccourcis() []raccourci {
	var l []raccourci
	ajout := func(nom, p string) {
		if p == "" {
			return
		}
		if st, err := os.Stat(p); err == nil && st.IsDir() {
			for _, x := range l {
				if strings.EqualFold(x.Chemin, p) {
					return
				}
			}
			l = append(l, raccourci{nom, p})
		}
	}
	if g := dossierGoogleDrive(); g != "" {
		ajout("Google Drive", g)
	} else if h, err := os.UserHomeDir(); err == nil {
		ajout("Google Drive", filepath.Join(h, "Google Drive"))
	}
	ajout("OneDrive", dossierOneDrive())
	if h, err := os.UserHomeDir(); err == nil {
		ajout("Documents", filepath.Join(h, "Documents"))
		ajout("Bureau", filepath.Join(h, "Desktop"))
		ajout("Téléchargements", filepath.Join(h, "Downloads"))
	}
	ajout("Dossier actuel des données", dossier())
	if l == nil {
		l = []raccourci{}
	}
	return l
}

func lecteurs() []raccourci {
	l := []raccourci{}
	for c := 'A'; c <= 'Z'; c++ {
		if _, err := os.Stat(string(c) + ":\\"); err == nil {
			l = append(l, raccourci{string(c) + ":", string(c) + ":\\"})
		}
	}
	return l
}

type element struct {
	Nom    string `json:"nom"`
	Chemin string `json:"chemin"`
	Taille int64  `json:"taille,omitempty"`
	Modif  string `json:"modif,omitempty"`
}

func routesExplorateur(mux *http.ServeMux) {
	mux.HandleFunc("/api/lister", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json; charset=utf-8")
		chemin := strings.TrimSpace(r.URL.Query().Get("chemin"))
		if chemin == "" {
			envoyerJSON(w, map[string]any{"raccourcis": raccourcis(), "lecteurs": lecteurs(), "chemin": ""})
			return
		}
		chemin = filepath.Clean(chemin)
		if len(chemin) == 2 && chemin[1] == ':' {
			chemin += "\\"
		}
		entrees, err := os.ReadDir(chemin)
		if err != nil {
			envoyerJSON(w, map[string]any{"erreur": err.Error()})
			return
		}
		dossiers, fichiers := []element{}, []element{}
		for _, e := range entrees {
			n := e.Name()
			if strings.HasPrefix(n, ".") || strings.HasPrefix(n, "$") || strings.EqualFold(n, "System Volume Information") {
				continue
			}
			p := filepath.Join(chemin, n)
			if e.IsDir() {
				dossiers = append(dossiers, element{Nom: n, Chemin: p})
				continue
			}
			if !strings.EqualFold(filepath.Ext(n), ".json") {
				continue
			}
			el := element{Nom: n, Chemin: p}
			if info, err := e.Info(); err == nil {
				el.Taille = info.Size()
				el.Modif = info.ModTime().Format("02/01/2006 15:04")
			}
			fichiers = append(fichiers, el)
		}
		tri := func(l []element) {
			sort.Slice(l, func(i, j int) bool { return strings.ToLower(l[i].Nom) < strings.ToLower(l[j].Nom) })
		}
		tri(dossiers)
		tri(fichiers)
		parent := filepath.Dir(chemin)
		if parent == chemin {
			parent = ""
		}
		envoyerJSON(w, map[string]any{"chemin": chemin, "parent": parent, "dossiers": dossiers, "fichiers": fichiers, "raccourcis": raccourcis(), "lecteurs": lecteurs()})
	})
}
