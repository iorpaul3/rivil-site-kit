import { useEffect, useState } from 'react'
import { CART_EVENT } from '@rivil-solutions/site-kit/react'
import type { Cart } from '@rivil-solutions/site-kit'

/** Numărul de bucăți din coș, actualizat la fiecare schimbare din pagină. */
export default function CartCount({ initial }: { initial: number }) {
  const [n, setN] = useState(initial)
  useEffect(() => {
    const on = (e: Event) => setN((e as CustomEvent<Cart>).detail.count)
    window.addEventListener(CART_EVENT, on)
    return () => window.removeEventListener(CART_EVENT, on)
  }, [])
  return n > 0 ? <span className="shop-count">{n}</span> : null
}
