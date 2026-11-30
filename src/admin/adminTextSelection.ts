import { useEffect } from 'react'

/**
 * Owner, 30.11.2026: «в админ панели и в админ приложении добавь возможность выделять текст. Мы ее убрали ранее, но мы ее должны
 * были убрать у пользователя… Во всех админ приложениях должна быть возможность мышкой потянуть и выделить текст». While an admin
 * screen is open (the PC panel, the phone and Mac admin app) the page marks the root, and styles/global.css lets every text there
 * be selected and copied; the players' screens stay unselectable (owner, 27.11.2026).
 */
let open = 0

export function useAdminTextSelection() {
  useEffect(() => {
    const root = document.documentElement
    open += 1
    root.setAttribute('data-admin-select', '')
    return () => {
      open -= 1
      if (!open) root.removeAttribute('data-admin-select')
    }
  }, [])
}
