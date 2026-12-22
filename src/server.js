import 'dotenv/config'
import { app } from './app.js'
import { pingDb } from './config/db.js'
import {
  ensureNewsAttachmentsTable,
  ensureNewsFeaturedColumn,
  ensureNewsPublicSchema,
} from './models/news.model.js'
import { ensureHomeNewsCategories } from './services/news.service.js'
import { ensureHomeLiveTable } from './models/homeLive.model.js'
import { ensureNeighborhoodsTable } from './models/neighborhoods.model.js'
import {
  ensureCategoryTaxonomyColumns,
  markKnownPrincipalCategories,
} from './models/category.model.js'
import { HOME_NEWS_CATEGORY_NAMES } from './utils/newsCategoryGuess.js'
import { ensureNewsStoryTables } from './models/newsStory.model.js'
import { ensureWorksTables, seedDraftWorks } from './models/works.model.js'
import { migrateApprovedNewsTaxonomy } from './services/newsTaxonomy.service.js'
import { ensureMapPlacesTables, seedMapPlaces } from './models/mapPlaces.model.js'
import { ensureEventSchema } from './models/event.model.js'
import { ensureTourismGuideTable } from './models/tourismGuide.model.js'
import { ensureTourismPlaceExtras } from './models/tourismPlace.model.js'

const port = Number(process.env.PORT || 4000)
async function bootstrap() {
  try {
    await pingDb()
    console.log('Conexion a MySQL: OK')
  } catch (err) {
    const reason = err?.code ? `${err.code}: ${err.message}` : err?.message || String(err)
    console.error(`No se pudo conectar a MySQL al iniciar -> ${reason}`)
    process.exit(1)
  }

  try {
    await ensureNewsAttachmentsTable()
    console.log('Esquema news_attachments: OK')
  } catch (err) {
    console.error('No se pudo asegurar la tabla news_attachments:', err?.message || err)
  }

  try {
    await ensureNewsFeaturedColumn()
    await ensureNewsPublicSchema()
    console.log('Esquema news público: OK')
  } catch (err) {
    console.error('No se pudo asegurar el esquema de noticias:', err?.message || err)
  }

  try {
    const assigned = await ensureHomeNewsCategories()
    if (assigned.length) {
      console.log(`Categorías de noticias inferidas: ${assigned.length}`)
      for (const item of assigned) {
        console.log(`  #${item.id} «${item.title}» → ${item.category}`)
      }
    }
  } catch (err) {
    console.error('No se pudieron inferir categorías de noticias:', err?.message || err)
  }

  try {
    await ensureHomeLiveTable()
    console.log('Esquema home_live_content: OK')
  } catch (err) {
    console.error('No se pudo asegurar la tabla home_live_content:', err?.message || err)
  }

  try {
    await ensureNeighborhoodsTable()
    console.log('Esquema home_neighborhoods_content: OK')
  } catch (err) {
    console.error('No se pudo asegurar la tabla home_neighborhoods_content:', err?.message || err)
  }

  try {
    await ensureCategoryTaxonomyColumns()
    await markKnownPrincipalCategories(HOME_NEWS_CATEGORY_NAMES)
    const tax = await migrateApprovedNewsTaxonomy()
    console.log(
      `Taxonomía noticias migrada: ${tax.news} notas, ${tax.moved} recategorizadas, ${tax.tagged} con etiqueta`,
    )
  } catch (err) {
    console.error('No se pudo migrar la taxonomía de noticias:', err?.message || err)
  }

  try {
    await ensureNewsStoryTables()
    console.log('Esquema news_story_groups: OK')
  } catch (err) {
    console.error('No se pudo asegurar news_story_groups:', err?.message || err)
  }

  try {
    await ensureWorksTables()
    await seedDraftWorks()
    console.log('Esquema public_works: OK')
  } catch (err) {
    console.error('No se pudo asegurar public_works:', err?.message || err)
  }

  try {
    await ensureMapPlacesTables()
    await seedMapPlaces()
    console.log('Esquema map_places: OK')
  } catch (err) {
    console.error('No se pudo asegurar map_places:', err?.message || err)
  }

  try {
    await ensureEventSchema()
    console.log('Esquema events (agenda): OK')
  } catch (err) {
    console.error('No se pudo asegurar events:', err?.message || err)
  }

  try {
    await ensureTourismGuideTable()
    await ensureTourismPlaceExtras()
    console.log('Esquema guía turística: OK')
  } catch (err) {
    console.error('No se pudo asegurar guía turística:', err?.message || err)
  }

  const server = app.listen(port, () => {
    console.log(`API escuchando en http://127.0.0.1:${port}`)
    console.log(`  Salud: GET http://127.0.0.1:${port}/api/health`)
  })

  server.on('error', (err) => {
    if (err.code === 'EADDRINUSE') {
      console.error(
        `\nEl puerto ${port} ya está en uso (¿quedó otra instancia del servidor abierta?).\n` +
          `Opciones: cerrá ese proceso, o definí otro puerto en .env: PORT=4001\n`,
      )
    } else {
      console.error(err)
    }
    process.exit(1)
  })
}

bootstrap()
