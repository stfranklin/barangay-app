import { useState } from 'react';
import { View, Text, ScrollView, Pressable } from 'react-native';
import * as DocumentPicker from 'expo-document-picker';
import { Btn } from '../components/ui';
import { useAuth } from '../components/auth';

export default function Verify() {
  const { profile, session, submitId, refreshProfile, signOut } = useAuth();
  const [file, setFile] = useState(null);
  const [proofFile, setProofFile] = useState(null);
  const [addressOnId, setAddressOnId] = useState(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const rejected = profile?.status === 'rejected';
  const waiting = profile?.status === 'pending' && !!profile?.id_path;

  const pick = async (setSelectedFile) => {
    const result = await DocumentPicker.getDocumentAsync({ type: ['image/jpeg', 'image/png', 'image/webp', 'application/pdf'], copyToCacheDirectory: true });
    if (result.canceled) return;
    const asset = result.assets[0];
    if (asset.size && asset.size > 5 * 1024 * 1024) return setErr('Each file must be 5 MB or smaller.');
    setErr('');
    setSelectedFile(asset);
  };

  const send = async () => {
    setBusy(true);
    setErr('');
    const error = await submitId(file, proofFile, addressOnId);
    if (error) setErr(error);
    else {
      setFile(null);
      setProofFile(null);
      setAddressOnId(null);
    }
    setBusy(false);
  };

  return (
    <ScrollView className='flex-1 bg-canvas' contentContainerClassName='flex-grow justify-center p-6'>
      <View className='w-full max-w-md self-center'>
        <View className='mb-6 border-l-4 border-crimson pl-4'>
          <Text className='text-sm font-semibold tracking-widest text-muted'>BARANGAY SERVICES PORTAL</Text>
          <Text className='mt-2 text-2xl font-bold text-ink'>
            {waiting ? 'Waiting for approval' : rejected ? 'Account not approved' : 'Verify your identity'}
          </Text>
          <Text className='mt-1 text-muted'>{session?.user?.email}</Text>
        </View>

        {waiting ? (
          <>
            <Text className='text-muted'>Your ID and residency details were received. A barangay administrator will review them. You can use the app once your account is approved.</Text>
            <Btn label='Check again' onPress={refreshProfile} />
          </>
        ) : (
          <>
            {rejected && <Text className='mb-3 text-crimson'>Reason: {profile?.reject_reason || 'No reason given.'} Upload a new ID to try again.</Text>}
            <Text className='mb-3 text-muted'>Upload a clear photo or PDF of a valid government ID (maximum 5 MB). These files are used to verify identity and residence; only you and barangay administrators can view them.</Text>
            <Btn outline label={file ? 'Choose a different ID file' : 'Choose government ID'} onPress={() => pick(setFile)} />
            <Text className='-mt-1 text-xs text-muted'>Examples: National ID (PhilSys/ePhilID), passport, driver’s license, SSS/UMID, GSIS eCard, or PhilHealth ID.</Text>
            {file ? <Text className='mt-3 text-ink'>{file.name}</Text> : null}
            <Text className='mb-2 mt-4 font-semibold text-ink'>Does this ID show your current address in Barangay Halang?</Text>
            <View className='mb-2 flex-row gap-2'>
              {[true, false].map((value) => (
                <Pressable
                  key={String(value)}
                  accessibilityRole='radio'
                  accessibilityState={{ checked: addressOnId === value }}
                  onPress={() => {
                    setAddressOnId(value);
                    if (value) setProofFile(null);
                    setErr('');
                  }}
                  className={`flex-1 items-center rounded-xl border px-3 py-3 ${addressOnId === value ? 'border-royal bg-blue-50' : 'border-line bg-white'}`}
                >
                  <Text className={`text-sm font-semibold ${addressOnId === value ? 'text-royal' : 'text-muted'}`}>{value ? 'Yes' : 'No'}</Text>
                </Pressable>
              ))}
            </View>
            {addressOnId === false && (
              <>
                <Text className='mb-2 text-sm text-muted'>Upload one document showing your current address, such as a barangay residency certificate or recent utility bill (maximum 5 MB).</Text>
                <Btn outline label={proofFile ? 'Choose a different proof of address' : 'Choose proof of address'} onPress={() => pick(setProofFile)} />
                {proofFile ? <Text className='mt-3 text-ink'>{proofFile.name}</Text> : null}
              </>
            )}
            {err ? <Text className='mt-3 text-crimson'>{err}</Text> : null}
            {addressOnId === null ? <Text className='mt-2 text-xs text-muted'>Choose Yes or No to continue.</Text> : null}
            <Btn label={busy ? 'Uploading...' : 'Submit for review'} onPress={send} disabled={!file || addressOnId === null || (addressOnId === false && !proofFile) || busy} />
          </>
        )}
        <Btn outline label='Sign out' onPress={signOut} />
      </View>
    </ScrollView>
  );
}
