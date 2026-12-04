import { useState } from 'react'

interface Props {
  value: string
  onChange: (e: React.ChangeEvent<HTMLInputElement>) => void
  placeholder?: string
  autoComplete?: string
}

export default function PasswordInput({ value, onChange, placeholder = 'Password', autoComplete }: Props) {
  const [show, setShow] = useState(false)
  return (
    <div className="relative">
      <input
        className="w-full rounded-lg border p-2.5 pr-20"
        type={show ? 'text' : 'password'}
        placeholder={placeholder}
        value={value}
        onChange={onChange}
        autoComplete={autoComplete}
        required
      />
      <button
        type="button"
        onClick={() => setShow(s => !s)}
        aria-label={show ? 'Sembunyikan password' : 'Tampilkan password'}
        className="absolute right-2 top-1/2 -translate-y-1/2 rounded px-2 py-1 text-xs text-emerald-700"
      >
        {show ? 'Sembunyikan' : 'Tampilkan'}
      </button>
    </div>
  )
}
