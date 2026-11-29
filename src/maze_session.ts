import p5 from "p5";
import { Maze, MazeBuilder, Point } from "./maze_builder"
import { FlagStartAndFinish } from "./stages/AbstractStage";
import { DiceInputStage, DiceResult } from "./stages/DiceInputStage";
import { DrawStepStage } from "./stages/DrawStepStage";
import { PaintShortestPath } from "./stages/PaintShortestPath";
import { SearchWithBreadthFirst } from "./stages/SearchWithBreadthFirst";
import { StageFeeder } from "./stage_feeder";

// build: 棒たおしで迷路をつくる / input: 子どもが振ったサイコロの目を入力して迷路をつくる
// search: たし算でゴールをさがす / all: コンピューターにぜんぶまかせる
export type SessionMode = "build" | "input" | "search" | "all"

// ひとつのキャンバスと迷路、そこで進めるステージをまとめて扱う
export class MazeSession {
    parent: HTMLElement
    border_outline: number
    instance: p5 | undefined
    builder: MazeBuilder | undefined
    panel_size: number
    mode: SessionMode | undefined
    feeder: StageFeeder | undefined
    speed: number   // 1秒あたりのステップ数

    draw_step: DrawStepStage | undefined
    dice_stage: DiceInputStage | undefined
    search_stage: SearchWithBreadthFirst | undefined
    path_stage: PaintShortestPath | undefined

    actions: ((p: p5) => void)[]    // 次のフレームの最初に描く処理
    started_at: number | undefined
    finished_at: number | undefined
    phase_seconds: number[]         // ③で、段階ごとにかかった時間（秒）
    resumed_at: number | undefined  // ③で、いまの段階をじどうで進めはじめた時刻

    on_frame: (() => void) | undefined  // 毎フレームの最後に呼ぶ（画面の表示を更新する）
    on_click: (() => void) | undefined  // キャンバスがクリックされたときに呼ぶ

    constructor(parent: HTMLElement, outline: number = 10) {
        this.parent = parent
        this.border_outline = outline
        this.panel_size = 0
        this.speed = 1
        this.actions = []
        this.phase_seconds = []
    }

    get maze(): Maze | undefined {
        return this.builder?.get_maze()
    }

    get finished(): boolean {
        if (this.mode == "input") {
            return this.dice_stage!.finished
        }
        return this.feeder?.finished ?? false
    }

    get playing(): boolean {
        return this.feeder?.playing ?? false
    }

    // 新しい迷路をつくり、キャンバスを用意する（auto_buildがfalseのときは柱を立てるところまで）
    create(width: number, height: number, panel_size: number, auto_build: boolean = true) {
        this.dispose()

        this.builder = new MazeBuilder(width, height)
        this.builder.pile_driving()
        if (auto_build) {
            this.builder.make_maze()
        }
        this.panel_size = panel_size

        const m = this.builder.get_maze()
        const canvas_width = this.border_outline * 2 + m.width * panel_size
        const canvas_height = this.border_outline * 2 + m.height * panel_size

        this.instance = new p5((p: p5) => {
            p.setup = () => {
                const canvas = p.createCanvas(canvas_width, canvas_height)
                canvas.elt.addEventListener("click", () => this.on_click?.())
                p.rectMode(p.CENTER)
                p.background(0)
            }

            p.draw = () => {
                while (this.actions.length > 0) {
                    this.actions.shift()!(p)
                }
                if (this.feeder) {
                    this.feeder.run(p)
                    if (this.feeder.finished && this.finished_at == undefined) {
                        this.finished_at = performance.now()
                    }
                }
                this.on_frame?.()
            }
        }, this.parent)
    }

    dispose() {
        this.instance?.remove()
        this.instance = undefined
        this.builder = undefined
        this.feeder = undefined
        this.dice_stage = undefined
        this.mode = undefined
        this.actions = []
    }

    // ① 柱を立てた状態から、サイコロで柱を1本ずつ倒していく
    start_build() {
        const p = this.instance!
        const m = this.maze!
        this.draw_step = new DrawStepStage(p, this.panel_size, this.builder!.topples, true, this.border_outline)
        const draw_step = this.draw_step
        this.actions.push((p) => draw_step.draw_board(m, p))
        this.set_stages("build", [draw_step.get_stage()])
    }

    // ① 子どもが振ったサイコロの目を入力して、柱を1本ずつ倒していく
    start_input() {
        const p = this.instance!
        const m = this.maze!
        const builder = this.builder!
        this.dice_stage = new DiceInputStage(p, this.panel_size, builder, this.border_outline)
        // ②で迷路を描き直すときにつかう（倒した柱の記録はbuilderと共有）
        this.draw_step = new DrawStepStage(p, this.panel_size, builder.topples, true, this.border_outline)
        this.mode = "input"
        this.feeder = undefined

        const dice_stage = this.dice_stage
        const draw_step = this.draw_step
        this.actions.push((p) => {
            draw_step.draw_board(m, p)
            dice_stage.draw_current(p)
        })
    }

    input_dice(dice: number): DiceResult | undefined {
        if (this.mode != "input") {
            return undefined
        }
        return this.dice_stage!.input(this.instance!, dice)
    }

    undo_dice() {
        if (this.mode == "input") {
            this.dice_stage!.undo(this.instance!)
        }
    }

    // サイコロの入力がとちゅうでも、残りの柱はコンピューターが倒して迷路を完成させる
    complete_input() {
        if (this.mode == "input" && !this.dice_stage!.finished) {
            this.dice_stage!.rolls = []
            this.builder!.make_maze()
        }
    }

    // ② ①でつくった迷路にスタートとゴールを置き、たし算でゴールからスタートまでさがす
    start_search() {
        const p = this.instance!
        const m = this.maze!
        const draw_step = this.draw_step!
        const [start, finish] = this.start_and_finish()
        const flags = new FlagStartAndFinish(p, this.panel_size, this.border_outline, start, finish).get_stage()

        // 前のたし算の数字を消すため、迷路を描き直す
        this.actions.push((p) => {
            draw_step.draw_complete(m, p)
            flags(m, p)
        })
        this.set_stages("search", this.search_stages(start, finish))
    }

    // ③ 迷路づくり・たし算・最短ルートを、クリックするたびに1段階ずつコンピューターにまかせる
    start_all() {
        const p = this.instance!
        const m = this.maze!
        this.draw_step = new DrawStepStage(p, this.panel_size, this.builder!.topples, false, this.border_outline)
        const draw_step = this.draw_step
        const [start, finish] = this.start_and_finish()
        const flags = new FlagStartAndFinish(p, this.panel_size, this.border_outline, start, finish).get_stage()

        // スタートとゴールはたし算の段階のはじめに置く
        const [run_search, run_path] = this.search_stages(start, finish)
        let flagged = false
        const flags_and_search = (m: Maze, p: p5) => {
            if (!flagged) {
                flags(m, p)
                flagged = true
            }
            return run_search(m, p)
        }

        this.actions.push((p) => draw_step.draw_board(m, p))
        this.set_stages("all", [draw_step.get_stage(), flags_and_search, run_path])

        const feeder = this.feeder!
        feeder.stop_at_stage_end = true
        feeder.on_stage_end = (index) => this.stop_phase_timer(index)
    }

    // ③の段階の名前（次にクリックしたときにやること）
    next_phase_label(): string | undefined {
        return ["迷路をつくる", "たし算をする", "最短ルートをぬる"][this.feeder?.stage_pointer ?? 0]
    }

    stop_phase_timer(index: number) {
        if (this.resumed_at != undefined) {
            this.phase_seconds[index] = (this.phase_seconds[index] ?? 0) + (performance.now() - this.resumed_at) / 1000
            this.resumed_at = undefined
        }
    }

    // 左下から右上まで
    start_and_finish(): [Point, Point] {
        const m = this.maze!
        return [new Point(0, m.height - 1), new Point(m.width - 1, 0)]
    }

    search_stages(start: Point, finish: Point) {
        const p = this.instance!
        this.search_stage = new SearchWithBreadthFirst(p, this.panel_size, this.border_outline, start, finish, this.maze!)
        const run_search = this.search_stage.get_stage()
        // 解決配列を共有
        this.path_stage = new PaintShortestPath(p, this.panel_size, this.border_outline, this.search_stage.resolve, start, finish)
        return [run_search, this.path_stage.get_stage()]
    }

    set_stages(mode: SessionMode, stages: ((m: Maze, p: p5) => boolean)[]) {
        this.mode = mode
        this.feeder = new StageFeeder(this.maze!, stages, this.speed)
        this.started_at = undefined
        this.finished_at = undefined
        this.phase_seconds = []
        this.resumed_at = undefined
    }

    set_speed(steps_per_second: number) {
        this.speed = steps_per_second
        if (this.feeder) {
            this.feeder.steps_per_second = steps_per_second
        }
    }

    play(on: boolean) {
        if (this.feeder == undefined) {
            return
        }
        if (on && !this.feeder.playing && !this.feeder.finished) {
            this.mark_started()
            this.resumed_at = performance.now()
        }
        if (!on && this.feeder.playing) {
            this.stop_phase_timer(this.feeder.stage_pointer)
        }
        this.feeder.play(on)
    }

    step() {
        if (this.feeder == undefined || this.feeder.finished) {
            return
        }
        this.mark_started()
        this.feeder.step()
    }

    mark_started() {
        if (this.started_at == undefined) {
            this.started_at = performance.now()
        }
    }

    // かかった時間（秒）
    elapsed_seconds(): number {
        if (this.started_at == undefined) {
            return 0
        }
        return ((this.finished_at ?? performance.now()) - this.started_at) / 1000
    }

    // 画面に出す途中経過
    status_text(): string {
        const draw = this.draw_step
        const walls = draw ? `たおした柱 ${draw.topple_pointer} / ${draw.topples.length} 本` : ""
        const search = this.search_stage ? `たし算 ${this.search_stage.depth} 回` : ""
        const path = this.path_stage && this.path_stage.steps > 0 ? `ルート ${this.path_stage.steps} マス` : ""

        switch (this.mode) {
            case "build":
                return [walls, `サイコロ ${draw!.roll_count} 回`].join("　・　")
                    + (this.finished ? "　→ 迷路のできあがり！" : "")
            case "input": {
                const dice = this.dice_stage!
                return `たおした柱 ${dice.toppled_count} / ${dice.columns.length} 本　・　サイコロ ${dice.roll_count} 回`
                    + (this.finished ? "　→ 迷路のできあがり！" : "")
            }
            case "search":
                return [search, path].filter(s => s != "").join("　・　")
                    + (this.finished ? "　→ さいたんルートが見つかった！" : "")
            case "all": {
                // 段階ごとにかかった時間をそえる
                const with_time = (text: string, index: number) => {
                    const seconds = this.phase_seconds[index]
                    return seconds == undefined ? text : `${text}（${seconds.toFixed(2)} 秒）`
                }
                const started = this.feeder!.stage_pointer + (this.playing ? 1 : 0)   // はじめた段階の数
                return [with_time(walls, 0), started >= 2 ? with_time(search, 1) : "", with_time(path, 2)].filter(s => s != "").join("　・　")
            }
            default:
                return ""
        }
    }
}
