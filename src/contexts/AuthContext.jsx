// ===================================================
// Auth Context — Firebase Authentication
// ===================================================

import React, { createContext, useContext, useState, useEffect } from 'react'
import { auth, googleProvider, db } from '../firebase'
import { signInWithPopup, signOut, onAuthStateChanged, createUserWithEmailAndPassword, signInWithEmailAndPassword, sendPasswordResetEmail, linkWithPopup, updateProfile } from 'firebase/auth'
import { doc, getDoc, setDoc, updateDoc, collection, query, where, getDocs, writeBatch, deleteField } from 'firebase/firestore'

const AuthContext = createContext(null)

// Admin email — this account gets admin privileges automatically
const ADMIN_EMAIL = 'ruebudu69@gmail.com'

// Admin only when the email is verified (matches the Firestore rules)
const isAdminUser = (firebaseUser) =>
  firebaseUser?.email === ADMIN_EMAIL && firebaseUser?.emailVerified === true

// Public profile (users/{uid}) never contains the email: it lives in accounts/{uid},
// readable only by the player and the admin. The email is kept in local state only.
const withEmail = (profile, firebaseUser) => ({ ...profile, email: firebaseUser?.email || null })

// Creates the profile + account doc, and claims the license key, in one atomic batch
async function createProfile(firebaseUser, profile, keyId = null) {
  const batch = writeBatch(db)
  batch.set(doc(db, 'users', firebaseUser.uid), profile)
  if (firebaseUser.email) {
    batch.set(doc(db, 'accounts', firebaseUser.uid), { email: firebaseUser.email })
  }
  if (keyId) {
    batch.update(doc(db, 'licenseKeys', keyId), {
      used: true,
      usedBy: firebaseUser.uid,
      usedAt: new Date().toISOString(),
    })
  }
  await batch.commit()
}

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null)
  const [userProfile, setUserProfile] = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(null)

  // Listen for auth state changes
  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (firebaseUser) => {
      if (firebaseUser) {
        setUser(firebaseUser)
        // Load user profile from Firestore
        try {
          const profileDoc = await getDoc(doc(db, 'users', firebaseUser.uid))
          if (profileDoc.exists()) {
            const data = profileDoc.data()

            // Migration: move the email out of the public profile
            if (data.email) {
              try {
                await setDoc(doc(db, 'accounts', firebaseUser.uid), { email: firebaseUser.email || data.email })
                await updateDoc(doc(db, 'users', firebaseUser.uid), { email: deleteField() })
              } catch (migrationErr) {
                console.warn('Email migration notice:', migrationErr)
              }
            }

            // Auto-unban and protect admin accounts
            if (data.isAdmin || isAdminUser(firebaseUser)) {
              data.isAdmin = true
              if (data.isBanned) {
                await updateDoc(doc(db, 'users', firebaseUser.uid), {
                  isBanned: false,
                  banReason: null,
                }).catch(console.error)
                data.isBanned = false
                data.banReason = null
              }
            }
            setUserProfile(withEmail(data, firebaseUser))
          }
        } catch (err) {
          console.error('Error loading profile:', err)
        }
      } else {
        setUser(null)
        setUserProfile(null)
      }
      setLoading(false)
    })

    return () => unsubscribe()
  }, [])


  // Validate a license key
  const validateLicenseKey = async (key) => {
    try {
      setError(null)
      const normalizedKey = key.trim().toUpperCase()

      if (!normalizedKey || normalizedKey.includes('/')) {
        throw new Error('Clé invalide. Vérifiez votre saisie.')
      }

      // The document ID is the key itself (keys cannot be listed by players)
      const keyDoc = await getDoc(doc(db, 'licenseKeys', normalizedKey))

      if (!keyDoc.exists()) {
        throw new Error('Clé invalide. Vérifiez votre saisie.')
      }

      const keyData = keyDoc.data()

      if (keyData.used) {
        throw new Error('Cette clé a déjà été utilisée.')
      }

      return { valid: true, keyDocId: keyDoc.id }
    } catch (err) {
      setError(err.message)
      return { valid: false, error: err.message }
    }
  }

  // Sign in with Google (after key validation)
  const signInWithGoogle = async (keyDocId = null) => {
    try {
      setError(null)
      const result = await signInWithPopup(auth, googleProvider)
      const firebaseUser = result.user

      // Check if user already has a profile
      const profileRef = doc(db, 'users', firebaseUser.uid)
      const profileDoc = await getDoc(profileRef)

      if (!profileDoc.exists()) {
        // New user — create profile
        if (!keyDocId) {
          // No valid key provided for new user
          await signOut(auth)
          setError("Vous avez besoin d'une clé de licence pour créer un compte.")
          return false
        }

        // Create user profile (+ claim the key atomically)
        const profile = {
          uid: firebaseUser.uid,
          displayName: firebaseUser.displayName || 'Joueur',
          photoURL: firebaseUser.photoURL,
          createdAt: new Date().toISOString(),
          licenseKey: keyDocId,
          isAdmin: isAdminUser(firebaseUser),
        }

        await createProfile(firebaseUser, profile, keyDocId)
        setUserProfile(withEmail(profile, firebaseUser))
      } else {
        setUserProfile(withEmail(profileDoc.data(), firebaseUser))
      }

      return true
    } catch (err) {
      console.error('Google sign in error:', err)
      setError('Erreur de connexion. Réessayez.')
      return false
    }
  }

  // Sign in existing user (no key needed)
  const signInExistingUser = async () => {
    try {
      setError(null)
      const result = await signInWithPopup(auth, googleProvider)
      const firebaseUser = result.user

      // Check if user has a profile
      const profileRef = doc(db, 'users', firebaseUser.uid)
      const profileDoc = await getDoc(profileRef)

      if (!profileDoc.exists()) {
        // Auto-create admin profile if it's the admin email
        if (isAdminUser(firebaseUser)) {
          const profile = {
            uid: firebaseUser.uid,
            displayName: firebaseUser.displayName || 'Admin',
            photoURL: firebaseUser.photoURL,
            createdAt: new Date().toISOString(),
            licenseKey: null,
            isAdmin: true,
          }
          await createProfile(firebaseUser, profile)
          setUserProfile(withEmail(profile, firebaseUser))
          return true
        }

        await signOut(auth)
        setError("Aucun compte trouvé. Vous avez besoin d'une clé de licence.")
        return false
      }

      setUserProfile(withEmail(profileDoc.data(), firebaseUser))
      return true
    } catch (err) {
      console.error('Sign in error:', err)
      setError('Erreur de connexion. Réessayez.')
      return false
    }
  }

  // Sign up with Email/Password
  const signUpWithEmail = async (email, password, pseudo, keyDocId) => {
    try {
      setError(null)
      if (!keyDocId) {
        setError("Vous avez besoin d'une clé de licence pour créer un compte.")
        return false
      }

      const result = await createUserWithEmailAndPassword(auth, email, password)
      const firebaseUser = result.user

      // Create user profile (+ claim the key atomically)
      const profile = {
        uid: firebaseUser.uid,
        displayName: pseudo || 'Joueur',
        photoURL: null,
        createdAt: new Date().toISOString(),
        licenseKey: keyDocId,
        isAdmin: isAdminUser(firebaseUser),
      }

      await createProfile(firebaseUser, profile, keyDocId)
      setUserProfile(withEmail(profile, firebaseUser))

      return true
    } catch (err) {
      console.error('Email sign up error:', err)
      if (err.code === 'auth/email-already-in-use') {
        setError('Cet email est déjà utilisé.')
      } else if (err.code === 'auth/weak-password') {
        setError('Le mot de passe doit faire au moins 6 caractères.')
      } else {
        setError('Erreur d\'inscription. Vérifiez vos informations.')
      }
      return false
    }
  }

  // Sign in with Email/Password
  const signInWithEmail = async (email, password) => {
    try {
      setError(null)
      const result = await signInWithEmailAndPassword(auth, email, password)
      const firebaseUser = result.user

      // Check if user has a profile
      const profileRef = doc(db, 'users', firebaseUser.uid)
      const profileDoc = await getDoc(profileRef)

      if (!profileDoc.exists()) {
        // Auto-create admin profile if it's the admin email
        if (isAdminUser(firebaseUser)) {
          const profile = {
            uid: firebaseUser.uid,
            displayName: 'Admin',
            photoURL: null,
            createdAt: new Date().toISOString(),
            licenseKey: null,
            isAdmin: true,
          }
          await createProfile(firebaseUser, profile)
          setUserProfile(withEmail(profile, firebaseUser))
          return true
        }

        await signOut(auth)
        setError("Aucun profil trouvé.")
        return false
      }

      setUserProfile(withEmail(profileDoc.data(), firebaseUser))
      return true
    } catch (err) {
      console.error('Email sign in error:', err)
      setError('Email ou mot de passe incorrect.')
      return false
    }
  }

  // Update Profile Picture
  const updateUserProfilePicture = async (fileOrUrl) => {
    try {
      setError(null)
      if (!user) throw new Error("Non connecté.")

      let finalUrl = fileOrUrl
      
      // If it's a File object, compress and convert to Base64
      if (fileOrUrl instanceof File) {
        finalUrl = await new Promise((resolve, reject) => {
          const reader = new FileReader()
          reader.onload = (e) => {
            const img = new Image()
            img.onload = () => {
              const canvas = document.createElement('canvas')
              const MAX_SIZE = 128 // Small PFP to save DB space
              let width = img.width
              let height = img.height

              if (width > height) {
                if (width > MAX_SIZE) {
                  height *= MAX_SIZE / width
                  width = MAX_SIZE
                }
              } else {
                if (height > MAX_SIZE) {
                  width *= MAX_SIZE / height
                  height = MAX_SIZE
                }
              }

              canvas.width = width
              canvas.height = height
              const ctx = canvas.getContext('2d')
              ctx.drawImage(img, 0, 0, width, height)
              
              // Compress to Base64 (WebP, 80% quality)
              resolve(canvas.toDataURL('image/webp', 0.8))
            }
            img.onerror = () => reject(new Error("Fichier image invalide."))
            img.src = e.target.result
          }
          reader.onerror = () => reject(new Error("Erreur de lecture du fichier."))
          reader.readAsDataURL(fileOrUrl)
        })
      }

      // Update Firestore
      const profileRef = doc(db, 'users', user.uid)
      await updateDoc(profileRef, { photoURL: finalUrl })

      // Update Firebase Auth Profile
      await updateProfile(user, { photoURL: finalUrl })

      setUserProfile(prev => ({ ...prev, photoURL: finalUrl }))
      return true
    } catch (err) {
      console.error('PFP update error:', err)
      setError('Erreur lors de la mise à jour de la photo.')
      return false
    }
  }

  // Reset Password
  const resetPassword = async (email) => {
    try {
      setError(null)
      await sendPasswordResetEmail(auth, email)
      return true
    } catch (err) {
      console.error('Reset password error:', err)
      setError('Erreur lors de l\'envoi de l\'email de réinitialisation.')
      return false
    }
  }

  // Link Google Account
  const linkGoogleAccount = async () => {
    try {
      setError(null)
      if (!user) throw new Error("Non connecté.")
      await linkWithPopup(user, googleProvider)
      return true
    } catch (err) {
      console.error('Link Google error:', err)
      if (err.code === 'auth/credential-already-in-use') {
        setError('Ce compte Google est déjà lié à un autre compte.')
      } else {
        setError('Erreur lors de l\'association du compte Google.')
      }
      return false
    }
  }

  // Logout
  const logout = async () => {
    try {
      await signOut(auth)
      setUser(null)
      setUserProfile(null)
    } catch (err) {
      console.error('Logout error:', err)
    }
  }

  // --- Ban System ---
  const banUser = async (reason = "Utilisation d'un Auto-Clicker ou logiciel tiers détectée.") => {
    if (!user) return

    // Admin immunity & simulation mode
    if (userProfile?.isAdmin || isAdminUser(user)) {
      console.warn('[Anti-Cheat Admin Bypass Triggered]', reason)
      window.dispatchEvent(
        new CustomEvent('system_toast', {
          detail: {
            type: 'error',
            title: '🛡️ [Anti-Cheat Simulé]',
            message: `⚠️ Vous seriez banni à ce moment !\nMotif : ${reason}\n(Action ignorée : vous êtes Administrateur).`,
          },
        })
      )
      return
    }

    try {
      const profileRef = doc(db, 'users', user.uid)
      await updateDoc(profileRef, {
        isBanned: true,
        banReason: reason,
        bannedAt: new Date().toISOString(),
      })
      setUserProfile(prev => ({ ...prev, isBanned: true, banReason: reason }))
    } catch (err) {
      console.error('Ban error:', err)
    }
  }



  const unbanUserByEmail = async (targetEmail) => {
    try {
      setError(null)
      const accountsRef = collection(db, 'accounts')
      const q = query(accountsRef, where('email', '==', targetEmail.trim()))
      const snapshot = await getDocs(q)
      
      if (snapshot.empty) {
        throw new Error('Utilisateur non trouvé avec cet email.')
      }

      const accountDoc = snapshot.docs[0]
      await updateDoc(doc(db, 'users', accountDoc.id), { isBanned: false, banReason: null })
      return true
    } catch (err) {
      console.error('Unban error:', err)
      setError(err.message || 'Erreur lors du débannissement.')
      return false
    }
  }

  const value = {
    user,
    userProfile,
    loading,
    error,
    setError,
    validateLicenseKey,
    signInWithGoogle,
    signInExistingUser,
    signUpWithEmail,
    signInWithEmail,
    updateUserProfilePicture,
    resetPassword,
    linkGoogleAccount,
    logout,
    banUser,
    unbanUserByEmail,
  }

  return (
    <AuthContext.Provider value={value}>
      {children}
    </AuthContext.Provider>
  )
}

export function useAuth() {
  const context = useContext(AuthContext)
  if (!context) {
    throw new Error('useAuth must be used within an AuthProvider')
  }
  return context
}

export default AuthContext
