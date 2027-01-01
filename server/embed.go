package main

import (
	"embed"
	"io/fs"
)

//go:embed all:web/dist
var embeddedWebFS embed.FS

func getWebDistFS() fs.FS {
	sub, err := fs.Sub(embeddedWebFS, "web/dist")
	if err != nil {
		panic(err)
	}
	return sub
}
