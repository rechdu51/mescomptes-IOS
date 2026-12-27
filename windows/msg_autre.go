//go:build !windows

package main

// Hors Windows (essais automatiques) : pas de boîtes de dialogue
import "fmt"

func alerte(msg, titre string)            { fmt.Println(titre + " : " + msg) }
func agrandir()                           {}
func choisirFichierWindows() string       { return "" }
func choisirDossierWindows(string) string { return "" }
