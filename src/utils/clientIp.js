/**
 * La dirección de quien visita. El servidor está detrás de Cloudflare: `req.ip` es la de Cloudflare
 * y la comparte mucha gente. El encabezado se puede falsear entrando por otro lado: sirve para topes
 * de uso, no para seguridad.
 */
export const clientIp = (req) => String(req.headers['cf-connecting-ip'] || req.ip || 'unknown').split(',')[0].trim()
