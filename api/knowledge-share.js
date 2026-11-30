import { handleKnowledgeShare } from '../server/knowledgeShareHandler.js'

// Knowledge Hub share links (/share/k/:id): Open Graph preview for social media, then the item page.
export default async function handler(req, res) {
  await handleKnowledgeShare(req, res)
}
