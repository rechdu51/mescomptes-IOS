package main

// Import d'un classeur Excel « Suivi_Budget » (.xlsx) : onglets Paramètres, Saisie, Récurrentes,
// Revenus récurrents, Crédits et Épargne. Lecture directe du fichier (aucune bibliothèque externe).

import (
	"archive/zip"
	"bytes"
	"encoding/xml"
	"fmt"
	"io"
	"math"
	"path"
	"strconv"
	"strings"
	"time"
)

type cellule struct {
	texte  string
	nombre float64
	estNum bool
}

type sheet map[string]cellule

// str : texte de la cellule (un nombre est écrit sans zéros inutiles)
func (s sheet) str(ref string) string {
	c, ok := s[ref]
	if !ok {
		return ""
	}
	if c.estNum {
		return strconv.FormatFloat(c.nombre, 'f', -1, 64)
	}
	return strings.TrimSpace(c.texte)
}

// num : valeur numérique (accepte « 12,5 ») ; ok=false si la cellule est vide ou illisible
func (s sheet) num(ref string) (float64, bool) {
	c, ok := s[ref]
	if !ok {
		return 0, false
	}
	if c.estNum {
		return c.nombre, true
	}
	t := strings.TrimSpace(c.texte)
	if t == "" {
		return 0, false
	}
	t = strings.Replace(strings.ReplaceAll(t, " ", ""), ",", ".", 1)
	v, err := strconv.ParseFloat(t, 64)
	if err != nil {
		return 0, false
	}
	return v, true
}

// date : date au format AAAA-MM-JJ (date Excel en nombre de jours, ou texte JJ/MM/AAAA)
func (s sheet) date(ref string) string {
	c, ok := s[ref]
	if !ok {
		return ""
	}
	if c.estNum {
		if c.nombre <= 0 {
			return ""
		}
		return time.Date(1899, 12, 30, 0, 0, 0, 0, time.UTC).AddDate(0, 0, int(math.Floor(c.nombre))).Format("2006-01-02")
	}
	t := strings.TrimSpace(c.texte)
	for _, f := range []string{"02/01/2006", "2006-01-02", "2/1/2006"} {
		if d, err := time.Parse(f, t); err == nil {
			return d.Format("2006-01-02")
		}
	}
	return ""
}

func readZip(z *zip.Reader, nom string) ([]byte, error) {
	for _, f := range z.File {
		if f.Name == nom {
			r, err := f.Open()
			if err != nil {
				return nil, err
			}
			defer r.Close()
			return io.ReadAll(r)
		}
	}
	return nil, fmt.Errorf("élément %s introuvable", nom)
}

// openWorkbook : toutes les feuilles du classeur, par nom d'onglet
func openWorkbook(b []byte) (map[string]sheet, error) {
	z, err := zip.NewReader(bytes.NewReader(b), int64(len(b)))
	if err != nil {
		return nil, fmt.Errorf("ce fichier n'est pas un classeur Excel (.xlsx) valide")
	}
	var partages []string
	if x, err := readZip(z, "xl/sharedStrings.xml"); err == nil {
		var sst struct {
			SI []struct {
				T string `xml:"t"`
				R []struct {
					T string `xml:"t"`
				} `xml:"r"`
			} `xml:"si"`
		}
		if xml.Unmarshal(x, &sst) == nil {
			for _, si := range sst.SI {
				t := si.T
				for _, r := range si.R {
					t += r.T
				}
				partages = append(partages, t)
			}
		}
	}
	wbx, err := readZip(z, "xl/workbook.xml")
	if err != nil {
		return nil, fmt.Errorf("ce fichier n'est pas un classeur Excel (.xlsx) valide")
	}
	var wb struct {
		Sheets []struct {
			Name string `xml:"name,attr"`
			RID  string `xml:"http://schemas.openxmlformats.org/officeDocument/2006/relationships id,attr"`
		} `xml:"sheets>sheet"`
	}
	if err := xml.Unmarshal(wbx, &wb); err != nil {
		return nil, fmt.Errorf("ce fichier n'est pas un classeur Excel (.xlsx) valide")
	}
	relx, err := readZip(z, "xl/_rels/workbook.xml.rels")
	if err != nil {
		return nil, fmt.Errorf("ce fichier n'est pas un classeur Excel (.xlsx) valide")
	}
	var rels struct {
		R []struct {
			ID     string `xml:"Id,attr"`
			Target string `xml:"Target,attr"`
		} `xml:"Relationship"`
	}
	if err := xml.Unmarshal(relx, &rels); err != nil {
		return nil, fmt.Errorf("ce fichier n'est pas un classeur Excel (.xlsx) valide")
	}
	cibles := map[string]string{}
	for _, r := range rels.R {
		t := r.Target
		if strings.HasPrefix(t, "/") {
			t = strings.TrimPrefix(t, "/")
		} else {
			t = path.Join("xl", t)
		}
		cibles[r.ID] = t
	}
	res := map[string]sheet{}
	for _, s := range wb.Sheets {
		x, err := readZip(z, cibles[s.RID])
		if err != nil {
			continue
		}
		var ws struct {
			C []struct {
				R  string `xml:"r,attr"`
				T  string `xml:"t,attr"`
				V  string `xml:"v"`
				IS struct {
					T string `xml:"t"`
					R []struct {
						T string `xml:"t"`
					} `xml:"r"`
				} `xml:"is"`
			} `xml:"sheetData>row>c"`
		}
		if xml.Unmarshal(x, &ws) != nil {
			continue
		}
		f := sheet{}
		for _, c := range ws.C {
			switch c.T {
			case "s":
				if i, err := strconv.Atoi(strings.TrimSpace(c.V)); err == nil && i >= 0 && i < len(partages) {
					f[c.R] = cellule{texte: partages[i]}
				}
			case "inlineStr":
				t := c.IS.T
				for _, r := range c.IS.R {
					t += r.T
				}
				f[c.R] = cellule{texte: t}
			case "str", "e":
				f[c.R] = cellule{texte: c.V}
			case "b":
				if c.V == "1" {
					f[c.R] = cellule{texte: "Oui"}
				} else {
					f[c.R] = cellule{texte: "Non"}
				}
			default:
				if v, err := strconv.ParseFloat(strings.TrimSpace(c.V), 64); err == nil {
					f[c.R] = cellule{nombre: v, estNum: true}
				} else if c.V != "" {
					f[c.R] = cellule{texte: c.V}
				}
			}
		}
		res[s.Name] = f
	}
	return res, nil
}

// ---------- Données MesComptes (même forme que MesComptes-donnees.json) ----------
type Categorie struct {
	Nom    string   `json:"nom"`
	Credit bool     `json:"credit"`
	Budget *float64 `json:"budget"`
}
type Op struct {
	ID       string  `json:"id"`
	Mois     int     `json:"mois"`
	Annee    int     `json:"annee"`
	Date     string  `json:"date"`
	Type     string  `json:"type"`
	Cat      string  `json:"cat"`
	Lib      string  `json:"lib"`
	Montant  float64 `json:"montant"`
	Compte   string  `json:"compte"`
	Remplace string  `json:"remplace"`
}
type Rec struct {
	ID      string             `json:"id"`
	Lib     string             `json:"lib"`
	Cat     string             `json:"cat"`
	Montant float64            `json:"montant"`
	Actif   bool               `json:"actif"`
	Forces  map[string]float64 `json:"forces"`
}
type Credit struct {
	ID           string   `json:"id"`
	Nom          string   `json:"nom"`
	Organisme    string   `json:"organisme"`
	Capital      *float64 `json:"capital"`
	Taux         *float64 `json:"taux"`
	Duree        *float64 `json:"duree"`
	Date1        string   `json:"date1"`
	Assurance    *float64 `json:"assurance"`
	Premiere     *float64 `json:"premiere"`
	MensManuelle *float64 `json:"mensManuelle"`
	RestantConnu *float64 `json:"restantConnu"`
	DateRestant  string   `json:"dateRestant"`
	Genre        string   `json:"genre"`
}
type Releve struct {
	ID      string  `json:"id"`
	Credit  string  `json:"credit"`
	Date    string  `json:"date"`
	Montant float64 `json:"montant"`
	Note    string  `json:"note"`
}
type Compte struct {
	ID     string  `json:"id"`
	Nom    string  `json:"nom"`
	Depart float64 `json:"depart"`
}
type Objectif struct {
	ID     string   `json:"id"`
	Nom    string   `json:"nom"`
	Compte string   `json:"compte"`
	Cible  float64  `json:"cible"`
	Date   string   `json:"date"`
	Hors   *float64 `json:"hors"`
}
type Donnees struct {
	Version    int         `json:"version"`
	Categories []Categorie `json:"categories"`
	Ops        []Op        `json:"ops"`
	Recs       []Rec       `json:"recs"`
	Revs       []Rec       `json:"revs"`
	Credits    []Credit    `json:"credits"`
	Releves    []Releve    `json:"releves"`
	Comptes    []Compte    `json:"comptes"`
	Objectifs  []Objectif  `json:"objectifs"`
	Seq        int         `json:"seq"`
}

// moisIndex : « Janvier » → 1 … « Décembre » → 12 (sans tenir compte des accents ni des majuscules) ; 0 si inconnu
func moisIndex(s string) int {
	s = strings.ToLower(strings.TrimSpace(s))
	s = strings.NewReplacer("é", "e", "è", "e", "ê", "e", "û", "u", "ù", "u", "ô", "o").Replace(s)
	for i, m := range []string{"janvier", "fevrier", "mars", "avril", "mai", "juin", "juillet", "aout", "septembre", "octobre", "novembre", "decembre"} {
		if s == m {
			return i + 1
		}
	}
	if n, err := strconv.Atoi(s); err == nil && n >= 1 && n <= 12 {
		return n
	}
	return 0
}

func ptr(v float64, ok bool) *float64 {
	if !ok {
		return nil
	}
	return &v
}

func importXLSX(b []byte) (*Donnees, error) {
	wb, err := openWorkbook(b)
	if err != nil {
		return nil, err
	}
	for _, n := range []string{"Paramètres", "Saisie"} {
		if _, ok := wb[n]; !ok {
			return nil, fmt.Errorf("onglet « %s » introuvable : ce classeur n'a pas la structure de Suivi_Budget", n)
		}
	}
	d := &Donnees{Version: 1, Categories: []Categorie{}, Ops: []Op{}, Recs: []Rec{}, Revs: []Rec{}, Credits: []Credit{}, Releves: []Releve{}, Comptes: []Compte{}, Objectifs: []Objectif{}}
	n := 0
	id := func(p string) string { n++; return p + strconv.Itoa(n) }
	c := func(col string, ligne int) string { return col + strconv.Itoa(ligne) }

	// Paramètres : année en B3, catégories lignes 5 à 48 (A nom, B « Oui » = crédit, C budget)
	p := wb["Paramètres"]
	annee := time.Now().Year()
	if v, ok := p.num("B3"); ok && v > 0 {
		annee = int(v)
	}
	for l := 5; l < 49; l++ {
		nom := p.str(c("A", l))
		if nom == "" {
			continue
		}
		bud, ok := p.num(c("C", l))
		d.Categories = append(d.Categories, Categorie{Nom: nom, Credit: strings.EqualFold(p.str(c("B", l)), "Oui"), Budget: ptr(bud, ok)})
	}

	// Saisie : lignes 6 à 5003 (A mois, B année, C date, D type, E catégorie, F libellé, G montant, H compte d'épargne, M remplace)
	s := wb["Saisie"]
	for l := 6; l < 5004; l++ {
		typ, lib := s.str(c("D", l)), s.str(c("F", l))
		mt, okm := s.num(c("G", l))
		if typ == "" && lib == "" && !okm {
			continue
		}
		o := Op{ID: id("o"), Type: typ, Cat: s.str(c("E", l)), Lib: lib, Montant: mt, Compte: s.str(c("H", l)), Remplace: s.str(c("M", l)), Date: s.date(c("C", l)), Mois: moisIndex(s.str(c("A", l)))}
		if a, ok := s.num(c("B", l)); ok {
			o.Annee = int(a)
		}
		if o.Date != "" {
			if t, err := time.Parse("2006-01-02", o.Date); err == nil {
				if o.Annee == 0 {
					o.Annee = t.Year()
				}
				if o.Mois == 0 {
					o.Mois = int(t.Month())
				}
			}
		}
		if o.Annee == 0 {
			o.Annee = annee
		}
		d.Ops = append(d.Ops, o)
	}

	// Récurrentes et Revenus récurrents : lignes 6 à 54 (A libellé, B catégorie, C montant, D « Oui » = actif, E à P montants imposés par mois)
	moisCols := []string{"E", "F", "G", "H", "I", "J", "K", "L", "M", "N", "O", "P"}
	lireRec := func(nom, colCat string) []Rec {
		l := []Rec{}
		f, ok := wb[nom]
		if !ok {
			return l
		}
		for r := 6; r < 55; r++ {
			lib := f.str(c("A", r))
			if lib == "" {
				continue
			}
			mt, _ := f.num(c("C", r))
			x := Rec{ID: id("r"), Lib: lib, Cat: f.str(c(colCat, r)), Montant: mt, Actif: strings.EqualFold(f.str(c("D", r)), "Oui"), Forces: map[string]float64{}}
			for m, col := range moisCols {
				if v, ok := f.num(c(col, r)); ok {
					x.Forces[fmt.Sprintf("%d-%d", annee, m+1)] = v
				}
			}
			l = append(l, x)
		}
		return l
	}
	d.Recs = lireRec("Récurrentes", "B")
	d.Revs = lireRec("Revenus récurrents", "B")

	// Crédits : lignes 6 à 14 (A nom, B organisme, C capital, D taux, E durée, F 1re échéance, G assurance, H 1re mensualité,
	// I mensualité saisie, J restant dû connu, K date du restant dû) ; relevés lignes 21 à 219 (A date, B crédit, C montant, D note)
	if f, ok := wb["Crédits"]; ok {
		for r := 6; r < 15; r++ {
			nom := f.str(c("A", r))
			if nom == "" {
				continue
			}
			x := Credit{ID: id("c"), Nom: nom, Organisme: f.str(c("B", r)), Date1: f.date(c("F", r)), DateRestant: f.date(c("K", r)), Genre: "Consommation"}
			x.Capital = ptr(f.num(c("C", r)))
			x.Taux = ptr(f.num(c("D", r)))
			x.Duree = ptr(f.num(c("E", r)))
			x.Assurance = ptr(f.num(c("G", r)))
			x.Premiere = ptr(f.num(c("H", r)))
			x.MensManuelle = ptr(f.num(c("I", r)))
			x.RestantConnu = ptr(f.num(c("J", r)))
			d.Credits = append(d.Credits, x)
		}
		for r := 21; r < 220; r++ {
			dt := f.date(c("A", r))
			cr := f.str(c("B", r))
			if dt == "" || cr == "" {
				continue
			}
			mt, _ := f.num(c("C", r))
			d.Releves = append(d.Releves, Releve{ID: id("v"), Credit: cr, Date: dt, Montant: mt, Note: f.str(c("D", r))})
		}
	}

	// Épargne : comptes lignes 6 à 14 (A nom, B solde de départ) ; objectifs lignes 22 à 30 (A nom, B compte, C cible, D date, E hors épargne)
	if f, ok := wb["Épargne"]; ok {
		for r := 6; r < 15; r++ {
			nom := f.str(c("A", r))
			if nom == "" {
				continue
			}
			v, _ := f.num(c("B", r))
			d.Comptes = append(d.Comptes, Compte{ID: id("e"), Nom: nom, Depart: v})
		}
		for r := 22; r < 31; r++ {
			nom := f.str(c("A", r))
			if nom == "" {
				continue
			}
			cible, _ := f.num(c("C", r))
			d.Objectifs = append(d.Objectifs, Objectif{ID: id("j"), Nom: nom, Compte: f.str(c("B", r)), Cible: cible, Date: f.date(c("D", r)), Hors: ptr(f.num(c("E", r)))})
		}
	}
	d.Seq = n
	return d, nil
}
