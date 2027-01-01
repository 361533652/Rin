import { createContext } from "react";

export type Profile = {
  id: number;
  avatar: string;
  permission: boolean;
  name: string
}

export const ProfileContext = createContext<Profile | undefined>(undefined);

// 带 token 的访问在 profile 返回前仍属加载中，权限校验要等它就绪再判定
export const ProfileReadyContext = createContext(true);
