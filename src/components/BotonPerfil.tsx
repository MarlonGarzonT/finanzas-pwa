import { Link } from 'react-router-dom';
import { usePerfil } from '../data/usePerfil';
import { AvatarUsuario } from './AvatarUsuario';

// En el celular, el Perfil ya no es una pestaña: se abre desde la foto de la
// cuenta, a la derecha de la barra superior de cada pantalla de primer nivel.
// Se ve de 32px y el área táctil es de 44px.
export function BotonPerfil() {
  const perfil = usePerfil();
  if (!perfil) return null;
  return (
    <Link
      to="/perfil"
      aria-label="Perfil"
      className="flex size-11 shrink-0 items-center justify-center rounded-full transition-transform active:scale-95 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
    >
      <AvatarUsuario nombre={perfil.nombre} fotoUrl={perfil.fotoUrl} className="size-8 text-[13px]" />
    </Link>
  );
}
