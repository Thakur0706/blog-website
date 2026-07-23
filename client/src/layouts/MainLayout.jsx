import React, { useEffect } from 'react'
import Navbar from '../ components/Navbar'
import { Outlet } from 'react-router-dom'
import { useAuth } from '@clerk/clerk-react'
import axios from 'axios'

const MainLayout = () => {
  const { userId, getToken } = useAuth()

  useEffect(() => {
    const syncUser = async () => {
      if (userId) {
        try {
          const token = await getToken()
          await axios.post(
            `${import.meta.env.VITE_API_URL}/users/sync`,
            {},
            {
              headers: { Authorization: `Bearer ${token}` }
            }
          )
        } catch (error) {
          console.error("Failed to sync user:", error)
        }
      }
    }
    syncUser()
  }, [userId, getToken])

  return (
    <div className='max-w-7xl mx-auto px-4 md:px-8 lg:px-12 xl:px-16 2xl:px-32'>
        <Navbar />
        <Outlet/>
    </div>
  )
}

export default MainLayout