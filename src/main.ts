import { Point } from "./maze_builder";
import { MazeSession } from "./maze_session";
import { DiceResult } from "./stages/DiceInputStage";

type TabName = "build" | "search" | "computer"

const $ = <T extends HTMLElement>(id: string): T => document.getElementById(id) as T

// 迷路のマス数を読む。偶数のときは奇数に直して、テキストボックスの数値も書き換える
const get_value_as_odd = (id: string): number => {
    const input = $<HTMLInputElement>(id)
    const value = Math.max(parseInt(input.value) || 5, 3)
    const odd = value % 2 == 0 ? value + 1 : value
    input.value = odd.toString()
    return odd
}

const get_value_as_number = (id: string): number => {
    return parseInt($<HTMLInputElement>(id).value)
}

/**
 * 「じどう／とめる」「1回すすめる」「はやさ」をまとめて扱う
 * phase_mode のときは「1回すすめる」のかわりに、クリックするたびに次の段階をじどうで進める
 */
class Player {
    play_button: HTMLButtonElement
    step_button: HTMLButtonElement | null
    slider: HTMLInputElement
    output: HTMLOutputElement

    constructor(
        root: HTMLElement,
        public session: MazeSession,
        public is_ready: () => boolean,     // このタブで操作できる状態か
        public speed_of: (value: number) => number,
        public label_of: (speed: number) => string,
        public phase_mode: boolean = false,
    ) {
        this.play_button = root.querySelector(".js-play")!
        this.step_button = root.querySelector(".js-step")!
        this.slider = root.querySelector(".js-speed")!
        this.output = root.querySelector(".js-speed-label")!

        this.play_button.addEventListener("click", () => this.toggle_play())
        this.step_button?.addEventListener("click", () => this.step())
        this.slider.addEventListener("input", () => this.apply_speed())
        this.apply_speed()
    }

    get speed(): number {
        return this.speed_of(parseFloat(this.slider.value))
    }

    apply_speed() {
        this.output.textContent = this.label_of(this.speed)
        if (this.is_ready()) {
            this.session.set_speed(this.speed)
        }
    }

    toggle_play() {
        this.session.play(!this.session.playing)
        this.refresh()
    }

    // キャンバスのクリックやスペースキーで呼ぶ
    step() {
        if (!this.is_ready()) {
            return
        }
        if (this.phase_mode) {
            this.toggle_play()
        }
        else {
            this.session.step()
        }
    }

    refresh() {
        const ready = this.is_ready() && !this.session.finished
        this.play_button.disabled = !ready
        if (this.step_button) {
            this.step_button.disabled = !ready
        }
        this.play_button.textContent = this.play_label()
        this.play_button.classList.toggle("is-playing", this.session.playing)
    }

    play_label(): string {
        if (this.session.playing) {
            return "⏸ とめる"
        }
        if (!this.phase_mode) {
            return "▶ じどう"
        }
        if (this.session.finished) {
            return "おわり"
        }
        return `▶ ${this.session.next_phase_label() ?? "迷路をつくる"}`
    }
}

// ①と②は同じキャンバス（同じ迷路）を使い、③は別のキャンバスを使う
const main_session = new MazeSession($("canvas_main"))
const computer_session = new MazeSession($("canvas_computer"))

const per_second = (unit: string) => (speed: number) => `1秒に ${speed} ${unit}`

const build_player = new Player($("player_build"), main_session,
    () => main_session.mode == "build",
    (v) => v, per_second("回"))

const search_player = new Player($("player_search"), main_session,
    () => main_session.mode == "search",
    (v) => v, per_second("回"))

// ③のスライダーは 0〜100。1回/秒 から 10万回/秒 まで対数で変え、いちばん右は全力
const computer_player = new Player($("player_computer"), computer_session,
    () => computer_session.mode == "all",
    (v) => v >= 100 ? Infinity : Math.round(Math.pow(10, v / 20)),
    (speed) => isFinite(speed) ? `1秒に ${speed.toLocaleString()} 回` : "全力（できるかぎり速く）",
    true)

const players: Record<TabName, Player> = {
    build: build_player,
    search: search_player,
    computer: computer_player,
}

let active_tab: TabName = "build"

// 画面の表示を更新する
const refresh = () => {
    const session = active_tab == "computer" ? computer_session : main_session
    const status = $("status")
    const text = session.status_text()
    if (status.textContent != text) {
        status.textContent = text
    }
    // ②に進んだあとで①を見ているときは、新しい迷路をつくるよう案内する
    $("build_notice").hidden = !(active_tab == "build" && main_session.mode == "search")
    refresh_dice_input()
    players[active_tab].refresh()
}
main_session.on_frame = refresh
computer_session.on_frame = refresh

// キャンバスのクリック（スマホではタッチ）で1回すすむ
main_session.on_click = () => players[active_tab].step()
computer_session.on_click = () => players[active_tab].step()

// ①でサイコロを自分でふるか
const dice_by_hand = (): boolean => $<HTMLInputElement>("dice_by_hand").checked

// ① 柱を立てる（新しい迷路）
const new_build = () => {
    const by_hand = dice_by_hand()
    main_session.create(
        get_value_as_odd("build_width"),
        get_value_as_odd("build_height"),
        get_value_as_number("build_boxsize"),
        !by_hand)
    $("dice_feedback").textContent = ""
    if (by_hand) {
        main_session.start_input()
    }
    else {
        main_session.start_build()
        build_player.apply_speed()
    }
    refresh()
}

// ---- サイコロ入力モード ----

const direction_name = (from: Point, to: Point): string => {
    if (to.x < from.x) return "ひだり"
    if (to.x > from.x) return "みぎ"
    if (to.y < from.y) return "うえ"
    return "した"
}

// 入力した目でどうなったかを、子どもにわかることばにする
const dice_message = (result: DiceResult): string => {
    if (result.toppled) {
        return `${result.dice} → ${direction_name(result.column, result.target!)}にたおした！`
    }
    if (result.target == undefined) {
        return `${result.dice} → ふりなおし`
    }
    return `${result.dice} → ${direction_name(result.column, result.target)}はもう壁なので、ふりなおし`
}

const input_dice = (dice: number) => {
    const result = main_session.input_dice(dice)
    if (result) {
        $("dice_feedback").textContent = dice_message(result)
        refresh()
    }
}

const undo_dice = () => {
    main_session.undo_dice()
    $("dice_feedback").textContent = "1つもどしました"
    refresh()
}

const refresh_dice_input = () => {
    const by_hand = dice_by_hand()
    $("player_build").hidden = by_hand
    $("dice_input").hidden = !by_hand

    const ready = main_session.mode == "input"
    const stage = main_session.dice_stage
    document.querySelectorAll<HTMLButtonElement>("[data-dice]").forEach((button) => {
        button.disabled = !ready || main_session.finished
    })
    $<HTMLButtonElement>("dice_undo").disabled = !ready || stage == undefined || stage.roll_count == 0

    const position = ready ? stage!.current_position() : undefined
    const current = $("dice_current")
    if (!ready) {
        current.textContent = "「柱を立てる」をおすと、はじめられます"
    }
    else if (position == undefined) {
        current.textContent = "ぜんぶの柱をたおしました！ ②へすすもう"
    }
    else {
        current.textContent = `いまの柱: 下から ${position[0]} 段目・左から ${position[1]} 本目`
    }
}

document.querySelectorAll<HTMLButtonElement>("[data-dice]").forEach((button) => {
    button.addEventListener("click", () => input_dice(parseInt(button.dataset.dice!)))
})
$("dice_undo").addEventListener("click", undo_dice)

// サイコロをふる人を切りかえたら、新しい迷路でやりなおす（②で使っているときは表示だけ切りかえる）
document.querySelectorAll<HTMLInputElement>("input[name=dice_mode]").forEach((radio) => {
    radio.addEventListener("change", () => {
        if (main_session.mode == "build" || main_session.mode == "input") {
            new_build()
        }
        refresh()
    })
})

// ② ①の迷路を引き継いでたし算をはじめる（①がまだなら、①の設定で迷路をつくる）
const new_search = () => {
    if (main_session.maze == undefined) {
        new_build()
    }
    main_session.complete_input()
    $("dice_feedback").textContent = ""
    main_session.start_search()
    search_player.apply_speed()
}

// ③ 新しい迷路で柱を立てる。あとはクリックするたびに1段階ずつコンピューターにまかせる
const new_computer = () => {
    computer_session.create(
        get_value_as_odd("computer_width"),
        get_value_as_odd("computer_height"),
        get_value_as_number("computer_boxsize"))
    computer_session.start_all()
    computer_player.apply_speed()
}

$("build_new").addEventListener("click", new_build)
$("search_restart").addEventListener("click", new_search)
$("computer_start").addEventListener("click", new_computer)

// タブの切り替え
const select_tab = (tab: TabName) => {
    active_tab = tab
    document.querySelectorAll<HTMLElement>("[data-tab]").forEach((button) => {
        const selected = button.dataset.tab == tab
        button.classList.toggle("is-active", selected)
        button.setAttribute("aria-selected", String(selected))
    })
    document.querySelectorAll<HTMLElement>("[data-panel]").forEach((panel) => {
        panel.hidden = panel.dataset.panel != tab
    })
    $("canvas_main").hidden = tab == "computer"
    $("canvas_computer").hidden = tab != "computer"

    // ほかのタブで動いているものはとめる
    if (tab == "computer") {
        main_session.play(false)
    }
    else {
        computer_session.play(false)
    }

    if (tab == "search" && main_session.mode != "search") {
        new_search()
    }
    else {
        players[tab].apply_speed()
    }
    refresh()
}

document.querySelectorAll<HTMLElement>("[data-tab]").forEach((button) => {
    button.addEventListener("click", () => select_tab(button.dataset.tab as TabName))
})

// ボタンを押したあとはフォーカスを外す（スペースキーでボタンが押し直されないように）
document.querySelectorAll<HTMLButtonElement>("button").forEach((button) => {
    button.addEventListener("click", () => button.blur())
})

// スペース・Enter・→キーで1回すすむ（入力欄に文字を打っているときは除く）
// サイコロ入力モードでは 1〜6 キーで目を入力し、Backspaceで1つもどす
document.addEventListener("keydown", (event) => {
    if (event.target instanceof HTMLInputElement && event.target.type != "radio") {
        return
    }
    if (active_tab == "build" && main_session.mode == "input") {
        if (event.key >= "1" && event.key <= "6") {
            input_dice(parseInt(event.key))
        }
        else if (event.key == "Backspace") {
            event.preventDefault()
            undo_dice()
        }
        return
    }
    if (event.target instanceof HTMLButtonElement) {
        return
    }
    if (event.key == " " || event.key == "Enter" || event.key == "ArrowRight") {
        event.preventDefault()
        players[active_tab].step()
    }
})

select_tab("build")
