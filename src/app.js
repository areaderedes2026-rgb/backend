import express from 'express'
import helmet from 'helmet'
import cors from 'cors'
import authRoutes from './routes/auth.routes.js'
import userRoutes from './routes/user.routes.js'
import newsRoutes from './routes/news.routes.js'
import categoryRoutes from './routes/category.routes.js'
import areaRoutes from './routes/area.routes.js'
import historyRoutes from './routes/history.routes.js'
import tourismPlaceRoutes from './routes/tourismPlace.routes.js'
import tourismGuideRoutes from './routes/tourismGuide.routes.js'
import { venuesRouter } from './routes/venues.routes.js'
import citizenAttentionRoutes from './routes/citizenAttention.routes.js'
import municipalServicesRoutes from './routes/municipalServices.routes.js'
import homeHeroRoutes from './routes/homeHero.routes.js'
import homeMapRoutes from './routes/homeMap.routes.js'
import homeEmergencyRoutes from './routes/homeEmergency.routes.js'
import homeLiveRoutes from './routes/homeLive.routes.js'
import neighborhoodsRoutes from './routes/neighborhoods.routes.js'
import uploadRoutes from './routes/upload.routes.js'
import intendenciaRoutes from './routes/intendencia.routes.js'
import legisladorEsteRoutes from './routes/legisladorEste.routes.js'
import concejoDeliberanteRoutes from './routes/concejoDeliberante.routes.js'
import ofertaAcademicaRoutes from './routes/ofertaAcademica.routes.js'
import gastronomicCatalogRoutes from './routes/gastronomicCatalog.routes.js'
import lodgingCatalogRoutes from './routes/lodgingCatalog.routes.js'
import fdcRoutes from './routes/fdc.routes.js'
import eventRoutes from './routes/event.routes.js'
import searchRoutes from './routes/search.routes.js'
import worksRoutes from './routes/works.routes.js'
import mapPlacesRoutes from './routes/mapPlaces.routes.js'
import civicRoutes from './routes/civic.routes.js'
import sitePageBannerRoutes from './routes/sitePageBanner.routes.js'
import { pingDb } from './config/db.js'
import { corsOriginOption } from './config/cors.js'
import { errorHandler, notFoundHandler } from './middlewares/error.middleware.js'

const app = express()
app.disable('x-powered-by')
app.set('trust proxy', 1)

app.use(
  cors({
    origin: corsOriginOption(),
    credentials: true,
  }),
)
app.use(
  helmet({
    crossOriginResourcePolicy: { policy: 'cross-origin' },
  }),
)
app.use(express.json({ limit: '2mb' }))

app.get('/api/health', async (req, res, next) => {
  try {
    await pingDb()
    res.status(200).json({
      ok: true,
      service: 'municipalidad-trancas-api',
      database: 'up',
    })
  } catch (e) {
    next(e)
  }
})

app.use('/api/auth', authRoutes)
app.use('/api/users', userRoutes)
app.use('/api/upload', uploadRoutes)
app.use('/api/categories', categoryRoutes)
app.use('/api/areas', areaRoutes)
app.use('/api/history', historyRoutes)
app.use('/api/tourism-places', tourismPlaceRoutes)
app.use('/api/tourism-guide', tourismGuideRoutes)
app.use('/api/citizen-attention', citizenAttentionRoutes)
app.use('/api/municipal-services', municipalServicesRoutes)
app.use('/api/home-hero', homeHeroRoutes)
app.use('/api/home-map', homeMapRoutes)
app.use('/api/home-emergency', homeEmergencyRoutes)
app.use('/api/home-live', homeLiveRoutes)
app.use('/api/home-neighborhoods', neighborhoodsRoutes)
app.use('/api/intendencia', intendenciaRoutes)
app.use('/api/legislador-este', legisladorEsteRoutes)
app.use('/api/concejo-deliberante', concejoDeliberanteRoutes)
app.use('/api/oferta-academica', ofertaAcademicaRoutes)
app.use('/api/catalogo-gastronomico/locales', venuesRouter('gastronomia'))
app.use('/api/catalogo-hospedajes/locales', venuesRouter('hospedajes'))
app.use('/api/catalogo-gastronomico', gastronomicCatalogRoutes)
app.use('/api/catalogo-hospedajes', lodgingCatalogRoutes)
app.use('/api/fdc', fdcRoutes)
app.use('/api/site-page-banners', sitePageBannerRoutes)
app.use('/api/events', eventRoutes)
app.use('/api/news', newsRoutes)
app.use('/api/search', searchRoutes)
app.use('/api/works', worksRoutes)
app.use('/api/map', mapPlacesRoutes)
app.use('/api/civic', civicRoutes)

app.use(notFoundHandler)
app.use(errorHandler)

export { app }
