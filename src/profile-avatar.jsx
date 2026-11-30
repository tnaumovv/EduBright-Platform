export function ProfileAvatar({ user, className = 'avatar' }) {
  return <span className={className} aria-hidden="true">
    {user.avatar ? <img className="profile-photo" src={user.avatar} alt="" /> : user.initials}
  </span>;
}
