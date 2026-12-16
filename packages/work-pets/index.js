/** 宿主入口：注册 workPets 会话投影。 */
import { workPetsProjection } from './src/host/office-projection.js'

export const inject = ['sessionProjections']

export async function apply(ctx) {
  await ctx.sessionProjections.register(workPetsProjection)
}
