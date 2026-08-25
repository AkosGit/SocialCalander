import { Client as ServerClient, Databases, Account, ID } from 'node-appwrite'

const endpoint = process.env.NEXT_PUBLIC_APPWRITE_ENDPOINT!
const project = process.env.NEXT_PUBLIC_APPWRITE_PROJECT!

export function createAdminClient() {
  const key = process.env.APPWRITE_API_KEY
  if (!key) throw new Error('APPWRITE_API_KEY is required for the admin client')
  const client = new ServerClient().setEndpoint(endpoint).setProject(project).setKey(key)
  return { client, databases: new Databases(client), account: new Account(client), ID }
}

export function createSessionClient(sessionSecret: string) {
  const client = new ServerClient().setEndpoint(endpoint).setProject(project).setSession(sessionSecret)
  return { client, databases: new Databases(client), account: new Account(client) }
}
