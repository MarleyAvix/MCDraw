import { registerDocumentType } from '../core/documentType'
import { mcdDocument } from './mcd'
import { sitemapDocument } from './sitemap'
import { mindmapDocument } from './mindmap'
import { apiDocument } from './api'
import { sequenceDocument } from './sequence'
import { stateDocument } from './state'
import { classesDocument } from './classes'
import { architectureDocument } from './architecture'

/** Types de document disponibles ; le premier est celui d'ouverture par défaut. */
export function registerDocuments() {
  registerDocumentType(mcdDocument)
  registerDocumentType(sitemapDocument)
  registerDocumentType(mindmapDocument)
  registerDocumentType(apiDocument)
  registerDocumentType(sequenceDocument)
  registerDocumentType(stateDocument)
  registerDocumentType(classesDocument)
  registerDocumentType(architectureDocument)
}
