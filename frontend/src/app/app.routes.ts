import { Type } from '@angular/core';
import { Routes } from '@angular/router';

export const routes: Routes = [
  {
    path: 'inventario',
    title: 'Inventario | MiTienda',
    loadComponent: async (): Promise<Type<unknown>> =>
      (await import('./inventario/inventario')).Inventario,
  },
  {
    path: 'pedidos',
    title: 'Pedidos | MiTienda',
    loadComponent: async (): Promise<Type<unknown>> => (await import('./pedidos/pedidos')).Pedidos,
  },
  {
    path: 'envios',
    title: 'Envíos | MiTienda',
    loadComponent: async (): Promise<Type<unknown>> => (await import('./envios/envios')).Envios,
  },
  {
    path: 'proveedores',
    title: 'Proveedores | MiTienda',
    loadComponent: async (): Promise<Type<unknown>> =>
      (await import('./proveedores/proveedores')).Proveedores,
  },
  {
    path: 'sucursales',
    title: 'Sucursales | MiTienda',
    loadComponent: async (): Promise<Type<unknown>> =>
      (await import('./sucursales/sucursales')).Sucursales,
  },
  {
    path: 'personal',
    title: 'Personal | MiTienda',
    loadComponent: async (): Promise<Type<unknown>> =>
      (await import('./personal/personal')).Personal,
  },
  {
    path: 'asistente',
    title: 'Asistente | MiTienda',
    loadComponent: async (): Promise<Type<unknown>> =>
      (await import('./asistente/asistente')).Asistente,
  },
  { path: '**', redirectTo: 'inventario' },
];
