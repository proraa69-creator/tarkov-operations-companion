import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import AdminProgramSheet from './AdminProgramSheet'
import type { AdminRequest } from './ownerAccess'

// Owner, 01.12.2026: «еще добавь сюда функции из админ приложения с самой программой». The PC panel's sections open in
// the admin app's own windows and talk to the server through the request they are given (no PC gateway there).
describe('the PC panel\'s sections in the admin app', () => {
  it('«Функции» reads the switches through the admin app\'s request', async () => {
    const request = vi.fn<AdminRequest>(async (_method, path) => (path.endsWith('/features') ? { features: { minimap: true } } : { grants: [] }))
    render(<AdminProgramSheet id="features" request={request} onClose={() => {}} />)
    expect(screen.getByRole('dialog', { name: 'Функции' })).toBeInTheDocument()
    await waitFor(() => expect(request).toHaveBeenCalledWith('GET', '/v1/accounts/me/admin/features'))
    expect(await screen.findByText('Местоположение на карте')).toBeInTheDocument()
  })

  it('«Баннер» works without the PC app: its state and history come through the given request', async () => {
    const request = vi.fn<AdminRequest>(async (_method, path) => (path.endsWith('/history') ? { history: [] } : { announcement: null }))
    render(<AdminProgramSheet id="banner" request={request} onClose={() => {}} />)
    await waitFor(() => expect(request).toHaveBeenCalledWith('GET', '/v1/accounts/me/admin/announcement'))
    expect(screen.getByRole('button', { name: /Показать всем/ })).toBeInTheDocument()
  })

  it('closes with «Назад»', async () => {
    const onClose = vi.fn()
    render(<AdminProgramSheet id="surveys" request={vi.fn<AdminRequest>(async () => ({ notices: [] }))} onClose={onClose} />)
    await userEvent.click(screen.getByRole('button', { name: 'Назад' }))
    expect(onClose).toHaveBeenCalled()
  })
})
