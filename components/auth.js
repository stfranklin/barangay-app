import { createContext, useContext, useEffect, useRef, useState } from 'react';
import { supabase } from '../lib/supabase';

const Ctx = createContext(null);
export const useAuth = () => useContext(Ctx);

export function AuthProvider({ children }) {
  const [session, setSession] = useState(null);
  const [profile, setProfile] = useState(null);
  const [loading, setLoading] = useState(true);
  const profileRequest = useRef(0);
  const authEventRevision = useRef(0);

  const loadProfile = async (uid) => {
    const requestId = ++profileRequest.current;
    try {
      const { data, error } = await supabase
        .from('profiles')
        .select('id, full_name, email, address, contact, role, active, status, reject_reason, id_path, proof_path, id_address_matches, created_at')
        .eq('id', uid)
        .maybeSingle();
      if (requestId !== profileRequest.current) return;
      if (error) {
        console.warn('Could not load the user profile:', error.message);
        setProfile(null);
        return;
      }
      setProfile(data);
    } catch (error) {
      if (requestId === profileRequest.current) {
        console.warn('Could not load the user profile:', error?.message || error);
        setProfile(null);
      }
    }
  };

  useEffect(() => {
    let mounted = true;
    const startupRevision = authEventRevision.current;
    const finishStartup = setTimeout(() => {
      if (mounted) setLoading(false);
    }, 4000);

    const { data: sub } = supabase.auth.onAuthStateChange((_e, s) => {
      if (!mounted) return;
      authEventRevision.current += 1;
      setSession(s);
      setLoading(false);
      if (s) {
        void loadProfile(s.user.id);
      } else {
        profileRequest.current += 1;
        setProfile(null);
      }
    });

    supabase.auth.getSession()
      .then(({ data, error }) => {
        if (!mounted || authEventRevision.current !== startupRevision) return;
        if (error) console.warn('Could not restore the saved session:', error.message);
        const nextSession = data?.session || null;
        setSession(nextSession);
        setLoading(false);
        if (nextSession) {
          void loadProfile(nextSession.user.id);
        } else {
          profileRequest.current += 1;
          setProfile(null);
        }
      })
      .catch((error) => {
        if (!mounted || authEventRevision.current !== startupRevision) return;
        console.warn('Could not restore the saved session:', error?.message || error);
        setSession(null);
        setProfile(null);
        setLoading(false);
      });

    return () => {
      mounted = false;
      clearTimeout(finishStartup);
      profileRequest.current += 1;
      sub.subscription.unsubscribe();
    };
  }, []);

  // Each helper returns an error message (or null on success).
  const signIn = async (email, password) =>
    (await supabase.auth.signInWithPassword({ email, password })).error?.message || null;

  const signUp = async (fields) => {
    const { data, error } = await supabase.auth.signUp({
      email: fields.email,
      password: fields.password,
      options: { data: { full_name: fields.name, address: fields.address, contact: fields.contact } },
    });
    if (error) {
      let message = error.message;
      if (/already (?:been )?registered|already exists|user_already_exists/i.test(message)) {
        message = 'Email already exists. Sign in or use a different email address.';
      }
      return { error: message, needsConfirm: false };
    }
    if (data.user && Array.isArray(data.user.identities) && data.user.identities.length === 0) {
      return { error: 'Email already exists. Sign in or use a different email address.', needsConfirm: false };
    }
    return { error: null, needsConfirm: !data.session };
  };

  // Uploads verification documents to the private bucket, then marks the account as waiting for review.
  const submitId = async (file, proofFile, addressOnId) => {
    const userId = session.user.id;
    const uploadFile = async (selectedFile, label) => {
      const ext = (selectedFile.name?.split('.').pop() || 'jpg').toLowerCase();
      const path = `${userId}/${Date.now()}-${label}.${ext}`;
      const body = await (await fetch(selectedFile.uri)).arrayBuffer();
      const { error } = await supabase.storage.from('ids').upload(path, body, { contentType: selectedFile.mimeType || 'image/jpeg' });
      if (error) throw error;
      return path;
    };

    try {
      const idPath = await uploadFile(file, 'id');
      const proofPath = proofFile ? await uploadFile(proofFile, 'residency') : null;
      const { error } = await supabase.rpc('submit_id', {
        p_path: idPath,
        p_proof_path: proofPath,
        p_address_on_id: addressOnId,
      });
      if (error) return error.message;
      await loadProfile(userId);
      return null;
    } catch (error) {
      return error?.message || 'Could not read the selected file.';
    }
  };

  const refreshProfile = () => (session ? loadProfile(session.user.id) : null);

  const createResident = async (resident) => {
    const { data, error } = await supabase.functions.invoke('create-resident', { body: resident });
    if (!error) return { error: data?.error || null };
    let message = error.message;
    try {
      const details = await error.context?.json?.();
      if (details?.error) message = details.error;
    } catch {
      // Keep the SDK error when the function response has no JSON body.
    }
    if (/already (?:been )?registered|already exists|user_already_exists|email_exists/i.test(message)) {
      message = 'Email already exists. Use a different email address.';
    }
    return { error: message };
  };

  const updatePassword = async (password) =>
    (await supabase.auth.updateUser({ password })).error?.message || null;

  const resetPassword = async (email) =>
    (await supabase.auth.resetPasswordForEmail(email)).error?.message || null;

  const updateProfile = async (fields) => {
    const { error } = await supabase.from('profiles').update(fields).eq('id', session.user.id);
    if (!error) await loadProfile(session.user.id);
    return error?.message || null;
  };

  const signOut = () => supabase.auth.signOut();

  return (
    <Ctx.Provider value={{ session, profile, loading, signIn, signUp, submitId, refreshProfile, createResident, resetPassword, updateProfile, updatePassword, signOut }}>
      {children}
    </Ctx.Provider>
  );
}
