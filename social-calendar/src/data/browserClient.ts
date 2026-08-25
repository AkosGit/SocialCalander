'use client'
import { Client, Account } from 'appwrite'
export function browserAccount() {
  const client = new Client()
    .setEndpoint(process.env.NEXT_PUBLIC_APPWRITE_ENDPOINT!)
    .setProject(process.env.NEXT_PUBLIC_APPWRITE_PROJECT!)
  return new Account(client)
}
