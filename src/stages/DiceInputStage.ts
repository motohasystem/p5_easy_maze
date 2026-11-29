import p5 from "p5"
import { CONST } from "../constants"
import { MazeBuilder, Point, TileType } from "../maze_builder"
import { AbstractStage } from "./AbstractStage"

// サイコロの目を入力した結果
export type DiceResult = {
    dice: number
    column: Point
    target: Point | undefined   // サイコロの目が指した先（5,6などで振り直しのときはundefined）
    toppled: boolean            // trueのときは柱を倒した。falseのときは振り直し
}

// 子どもが振ったサイコロの目を入力して、柱を1本ずつ倒していくステージ
export class DiceInputStage extends AbstractStage {
    builder: MazeBuilder
    columns: Point[]    // 柱を倒す順番
    rolls: number[]     // いま倒そうとしている柱で振った目
    color_dict: string[]

    constructor(p: p5, panel_size: number, builder: MazeBuilder, outline: number = 10) {
        super(p, panel_size, outline)
        this.builder = builder
        this.columns = builder.column_order()
        this.rolls = []

        this.color_dict = []
        this.color_dict[TileType.Board] = CONST.COLOR_TILE_BOARD
        this.color_dict[TileType.Column] = CONST.COLOR_TILE_COLUMN
        this.color_dict[TileType.Wall] = CONST.COLOR_TILE_WALL
    }

    // いま倒そうとしている柱
    get current(): Point | undefined {
        return this.columns[this.builder.topples.length]
    }

    get finished(): boolean {
        return this.current == undefined
    }

    get toppled_count(): number {
        return this.builder.topples.length
    }

    get roll_count(): number {
        return this.builder.topples.reduce((sum, t) => sum + t.rolls.length, 0) + this.rolls.length
    }

    // サイコロの目を1つ受け取って、柱を倒すか振り直しにする
    input(p: p5, dice: number): DiceResult | undefined {
        const column = this.current
        if (column == undefined) {
            return undefined
        }

        this.rolls.push(dice)
        const target = this.builder.dice_target(column, dice)
        const wall = this.builder.topple_target(column, dice)
        if (wall == undefined) {
            this.draw_current(p)
            return { dice, column, target, toppled: false }
        }

        this.builder.topple(column, wall, this.rolls)
        this.rolls = []

        // 倒した柱は元の色に戻し、壁の中に目を書き込む
        this.draw_rect(p, column, this.color_dict[TileType.Column])
        this.draw_rect(p, wall, this.color_dict[TileType.Wall])
        this.text(dice.toString(), wall, CONST.COLOR_DICE_ON_WALL)
        this.draw_current(p)

        return { dice, column, target, toppled: true }
    }

    // 入力をひとつ取り消す
    undo(p: p5) {
        if (this.rolls.length > 0) {
            this.rolls.pop()
            this.draw_current(p)
            return
        }

        const topple = this.builder.undo_topple()
        if (topple == undefined) {
            return
        }

        // 次に倒すはずだった柱の目印を消し、倒した柱を起こす
        const next = this.columns[this.builder.topples.length + 1]
        if (next) {
            this.draw_rect(p, next, this.color_dict[TileType.Column])
        }
        this.draw_rect(p, topple.wall, this.color_dict[TileType.Board])
        this.rolls = topple.rolls.slice(0, -1)
        this.draw_current(p)
    }

    // いま倒そうとしている柱に目印をつける（振り直しの目があれば書く）
    draw_current(p: p5) {
        const column = this.current
        if (column == undefined) {
            return
        }
        this.draw_rect(p, column, CONST.COLOR_CURRENT_COLUMN)
        const last = this.rolls[this.rolls.length - 1]
        if (last != undefined) {
            this.text(last.toString(), column)
        }
    }

    // いまの柱の場所（下から何段目、左から何本目）
    current_position(): [number, number] | undefined {
        const index = this.builder.topples.length
        if (this.current == undefined) {
            return undefined
        }
        const per_row = (this.builder.maze.width - 1) / 2
        return [Math.floor(index / per_row) + 1, index % per_row + 1]
    }
}
