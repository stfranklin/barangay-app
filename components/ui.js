import { Text, Pressable, ScrollView, View, TextInput } from 'react-native';

export function Btn({ label, onPress, disabled, outline }) {
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      className={`mt-4 items-center rounded-xl py-3 active:opacity-80 ${
        disabled ? 'bg-line' : outline ? 'border border-crimson bg-card' : 'bg-crimson'
      }`}
    >
      <Text className={`font-semibold ${disabled ? 'text-muted' : outline ? 'text-crimson' : 'text-white'}`}>{label}</Text>
    </Pressable>
  );
}

export function Field({ label, value, onChangeText, placeholder, keyboardType, secure, containerClassName = '', labelClassName = 'text-sm', labelNumberOfLines = 1 }) {
  return (
    <View className={`mb-3 ${containerClassName}`}>
      <Text className={`mb-1 ${labelClassName} text-muted`} numberOfLines={labelNumberOfLines}>{label}</Text>
      <TextInput
        value={value}
        onChangeText={onChangeText}
        placeholder={placeholder}
        placeholderTextColor='#6B7280'
        keyboardType={keyboardType}
        secureTextEntry={secure}
        multiline={false}
        numberOfLines={1}
        autoCapitalize='none'
        className='min-w-0 rounded-xl border border-line bg-card px-3 py-3 text-ink'
      />
    </View>
  );
}

export function Page({ title, onBack, children }) {
  return (
    <ScrollView className='flex-1' contentContainerClassName='p-5'>
      <View className='w-full max-w-3xl self-center'>
        {onBack && (
          <Pressable onPress={onBack}>
            <Text className='mb-2 text-crimson'>Back</Text>
          </Pressable>
        )}
        <Text className='mb-4 text-2xl font-bold text-ink'>{title}</Text>
        {children}
      </View>
    </ScrollView>
  );
}
