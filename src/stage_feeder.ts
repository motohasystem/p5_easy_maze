import p5 from "p5"
import { Maze } from "./maze_builder"

// 1ステップ進める関数。ステージが終わったらtrueを返す
export type Stage = (m: Maze, p: p5) => boolean

// ステージを順番に進める。じどうで進めるときは1秒あたりのステップ数で速さを決める
export class StageFeeder {
    stage_pointer: number
    stages: Stage[]
    maze: Maze
    playing: boolean            // trueのときはじどうで進める
    steps_per_second: number    // 1秒あたりに進めるステップ数（Infinityのときは全力）
    step_budget: number         // 次のフレームまでに進めるステップ数（端数を持ち越す）
    requested_steps: number     // 「1回すすめる」で頼まれたステップ数
    stop_at_stage_end: boolean  // trueのときは、ステージが終わるたびにじどうをとめる
    on_stage_end: ((index: number) => void) | undefined  // ステージが終わったときに呼ぶ

    constructor(m: Maze, stages: Stage[], steps_per_second: number = 1) {
        this.stage_pointer = 0
        this.stages = stages
        this.maze = m
        this.playing = false
        this.steps_per_second = steps_per_second
        this.step_budget = 0
        this.requested_steps = 0
        this.stop_at_stage_end = false
    }

    get finished(): boolean {
        return this.stage_pointer >= this.stages.length
    }

    play(on: boolean) {
        this.playing = on && !this.finished
        this.step_budget = 0
    }

    step() {
        this.requested_steps++
    }

    // 毎フレーム呼ぶ
    run(p: p5) {
        let steps = this.requested_steps
        this.requested_steps = 0

        if (this.playing) {
            if (!isFinite(this.steps_per_second)) {
                this.run_full_power(p)
                return
            }
            // 経過時間に応じて進めるステップ数を決める（タブが裏にあった時などに一気に進まないよう上限を設ける）
            const elapsed = Math.min(p.deltaTime, 100) / 1000
            this.step_budget += this.steps_per_second * elapsed
            const auto_steps = Math.floor(this.step_budget)
            this.step_budget -= auto_steps
            steps += auto_steps
        }

        for (let i = 0; i < steps && !this.finished; i++) {
            if (this.advance(p) && this.stop_at_stage_end) {
                break
            }
        }
    }

    // 全力: 画面が固まらない範囲（1フレームあたり約12ミリ秒）でできるだけ進める
    run_full_power(p: p5) {
        const limit = performance.now() + 12
        while (this.playing && performance.now() < limit) {
            for (let i = 0; i < 50 && this.playing; i++) {
                this.advance(p)
            }
        }
    }

    // 1ステップ進める。ステージが終わったらtrueを返す
    advance(p: p5): boolean {
        // trueが帰っていればステージが終わっているので次に進める
        if (!this.stages[this.stage_pointer](this.maze, p)) {
            return false
        }
        this.stage_pointer++
        if (this.finished || this.stop_at_stage_end) {
            this.playing = false
        }
        this.on_stage_end?.(this.stage_pointer - 1)
        return true
    }

}
