package main

import (
	"log"

	"github.com/pocketbase/pocketbase"
	"github.com/pocketbase/pocketbase/apis"
	"github.com/pocketbase/pocketbase/core"
)

func main() {
	app := pocketbase.New()

	app.OnServe().BindFunc(func(se *core.ServeEvent) error {
		if err := ensureSchema(app); err != nil {
			return err
		}

		registerGameRoutes(se)

		// Serve the embedded React + Vite PWA with SPA fallback
		se.Router.GET("/{path...}", apis.Static(getWebDistFS(), true))

		return se.Next()
	})

	if err := app.Start(); err != nil {
		log.Fatal(err)
	}
}
