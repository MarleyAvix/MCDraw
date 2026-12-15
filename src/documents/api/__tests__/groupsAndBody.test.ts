// @vitest-environment happy-dom
import { beforeEach, describe, expect, it } from 'vitest'
import { nextTick } from 'vue'
import { mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import EditEndpointModal from '../EditEndpointModal.vue'
import { useApiStore } from '../apiStore'
import { effectivePath, sampleJsonFor, sanitizeApi, tagsOf, type ApiDocument } from '../model'
import { buildOpenApi } from '../openapi'
import { buildPathTree } from '../pathTree'

beforeEach(() => {
  localStorage.clear()
  document.body.innerHTML = ''
  setActivePinia(createPinia())
})

describe('groupes de routes et tags OpenAPI', () => {
  const api: ApiDocument = {
    info: { title: 'Auth & Users', version: '1.0.0' },
    groups: [
      { id: 'g-auth', name: 'Authentification', prefix: '/auth', description: 'Connexion et session' },
      { id: 'g-users', name: 'Utilisateurs', prefix: '/users' },
      { id: 'g-admin', name: 'Administration' },
    ],
    resources: [],
    endpoints: [
      { id: 'e1', method: 'POST', groupId: 'g-auth', path: '/login', params: [], responses: [{ status: 200 }] },
      { id: 'e2', method: 'GET', groupId: 'g-auth', path: '/me', params: [], responses: [{ status: 200 }] },
      { id: 'e3', method: 'GET', groupId: 'g-users', path: '/', params: [], responses: [{ status: 200 }] },
      { id: 'e4', method: 'GET', groupId: 'g-users', path: '/{id}', params: [{ name: 'id', in: 'path', type: 'string' }], responses: [{ status: 200 }] },
      { id: 'e5', method: 'GET', groupId: 'g-admin', path: '/stats', params: [], responses: [{ status: 200 }] },
    ],
  }

  it('distingue préfixe de groupe et groupe documentaire sans préfixe', () => {
    expect(effectivePath(api.endpoints[0], api.groups)).toBe('/auth/login')
    expect(effectivePath(api.endpoints[1], api.groups)).toBe('/auth/me')
    expect(effectivePath(api.endpoints[2], api.groups)).toBe('/users')
    expect(effectivePath(api.endpoints[3], api.groups)).toBe('/users/{id}')
    expect(effectivePath(api.endpoints[4], api.groups)).toBe('/stats')

    expect(tagsOf(api.endpoints[0], api.groups)).toEqual(['Authentification'])
    expect(tagsOf(api.endpoints[4], api.groups)).toEqual(['Administration'])
  })

  it('construit l’arbre des chemins et le document OpenAPI avec les routes préfixées', () => {
    const tree = buildPathTree(api.endpoints, api.groups)
    expect(tree.map((n) => n.id)).toContain('/auth/login')
    expect(tree.map((n) => n.id)).toContain('/users/{id}')
    expect(tree.map((n) => n.id)).toContain('/stats')

    const spec = buildOpenApi(api) as { paths: Record<string, Record<string, { tags?: string[] }>>; tags?: Array<{ name: string }> }
    expect(Object.keys(spec.paths)).toEqual(['/auth/login', '/auth/me', '/users', '/users/{id}', '/stats'])
    expect(spec.paths['/auth/login'].post.tags).toEqual(['Authentification'])
    expect(spec.paths['/stats'].get.tags).toEqual(['Administration'])
    expect(spec.tags).toEqual([{ name: 'Authentification', description: 'Connexion et session' }])
  })
})

describe('corps JSON inline et exemples', () => {
  it('valide et exporte vers OpenAPI les propriétés inline et les exemples', () => {
    let seq = 0
    const doc = sanitizeApi(
      {
        info: {},
        resources: [],
        endpoints: [
          {
            method: 'POST',
            path: '/login',
            params: [],
            body: {
              type: 'object',
              description: 'Identifiants',
              fields: [
                { name: 'email', type: 'email', description: 'Adresse mail' },
                { name: 'password', type: 'string' },
                { name: 'remember', type: 'boolean', optional: true },
              ],
              example: '{"email":"alice@exemple.fr","password":"secret"}',
            },
            responses: [
              {
                status: 200,
                type: 'object',
                fields: [{ name: 'token', type: 'string' }],
                example: '{"token":"jwt-123"}',
              },
            ],
          },
        ],
      },
      () => `id-${++seq}`,
    )

    expect(doc.endpoints[0].body?.fields).toHaveLength(3)
    expect(doc.endpoints[0].body?.fields?.[2]).toMatchObject({ name: 'remember', type: 'bool', optional: true })

    const spec = buildOpenApi(doc) as {
      paths: Record<string, { post: { requestBody: { content: Record<string, { schema: { type: string; required: string[]; properties: Record<string, unknown> }; example: unknown }> }; responses: Record<string, { content: Record<string, { schema: { type: string }; example: unknown }> }> } }>
    }
    const reqJson = spec.paths['/login'].post.requestBody.content['application/json']
    expect(reqJson.schema.type).toBe('object')
    expect(reqJson.schema.required).toEqual(['email', 'password'])
    expect(reqJson.schema.properties.email).toMatchObject({ type: 'string', format: 'email', description: 'Adresse mail' })
    expect(reqJson.example).toEqual({ email: 'alice@exemple.fr', password: 'secret' })

    const resJson = spec.paths['/login'].post.responses['200'].content['application/json']
    expect(resJson.schema.type).toBe('object')
    expect(resJson.example).toEqual({ token: 'jwt-123' })
  })

  it('génère un exemple JSON à partir des propriétés', () => {
    const sample = JSON.parse(sampleJsonFor('object', [{ name: 'email', type: 'email' }, { name: 'age', type: 'int' }], []))
    expect(sample).toEqual({ email: 'utilisateur@exemple.fr', age: 1 })
  })

  it('permet de configurer un groupe et un corps JSON dans EditEndpointModal', async () => {
    const store = useApiStore()
    store.reset()
    const g = store.addGroup({ name: 'Authentification', prefix: '/auth' })
    const ep = store.addEndpoint('/login', 'POST')
    store.editingEndpointId = ep.id

    const w = mount(EditEndpointModal, { attachTo: document.body })
    const select = document.body.querySelector<HTMLSelectElement>('select[aria-label="Groupe"]')!
    select.value = g.id
    select.dispatchEvent(new Event('change'))
    await nextTick()

    const objBtn = [...document.body.querySelectorAll('button')].find((b) => b.textContent?.trim() === 'Objet JSON')!
    objBtn.click()
    await nextTick()

    const propName = document.body.querySelector<HTMLInputElement>('input[aria-label="Nom de la propriété"]')!
    propName.value = 'email'
    propName.dispatchEvent(new Event('input'))
    await nextTick()

    const preview = document.body.querySelector('pre[aria-label="Aperçu JSON du corps de requête"]')!
    expect(preview.textContent).toContain('"email"')

    const saveBtn = [...document.body.querySelectorAll('button')].find((b) => b.textContent?.trim() === 'Enregistrer')!
    saveBtn.click()
    await nextTick()

    const saved = store.endpointById.get(ep.id)!
    expect(saved.groupId).toBe(g.id)
    expect(saved.body?.type).toBe('object')
    expect(saved.body?.fields?.[0].name).toBe('email')
    w.unmount()
  })
})
