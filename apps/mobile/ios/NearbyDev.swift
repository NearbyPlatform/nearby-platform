import SwiftUI
import Foundation

private let departments = [
    ("customer","Customer"),("merchant","Merchant"),("rider","Rider"),("owner","Vehicle owner"),
    ("outlet","Outlet / hub"),("carrier","Carrier"),("transport_partner","Transport partner"),("administrator","Administrator")
]
private let forest = Color(red: 20/255, green: 77/255, blue: 71/255)
private let mint = Color(red: 236/255, green: 247/255, blue: 239/255)

private struct LoginResponse: Decodable { let mode: String; let token: String; let role: String }
private struct EmptyResponse: Decodable { let ok: Bool }
private struct Lane: Decodable, Identifiable { let id: String; let label: String; let count: Int }
private struct Shipment: Decodable, Identifiable {
    let id: String; let tracking: String; let status: String; let origin: String; let destination: String
    let weightKg: Double?; let lane: String; let action: String; let ready: Bool; let done: Bool
    let completedSteps: Int; let totalSteps: Int
}
private struct Workspace: Decodable {
    let mode: String; let role: String; let heading: String; let mission: String
    let active: Int; let completed: Int; let lanes: [Lane]; let items: [Shipment]
}
private enum FixtureError: Error { case invalidResponse; case invalidRoute }
private final class NoRedirect: NSObject, URLSessionTaskDelegate, @unchecked Sendable {
    func urlSession(_ session: URLSession, task: URLSessionTask, willPerformHTTPRedirection response: HTTPURLResponse, newRequest request: URLRequest, completionHandler: @escaping (URLRequest?) -> Void) { completionHandler(nil) }
}
private final class DevelopmentAPI {
    private let session: URLSession
    init() {
        let config = URLSessionConfiguration.ephemeral
        config.timeoutIntervalForRequest = 5
        config.timeoutIntervalForResource = 10
        config.httpShouldSetCookies = false
        config.httpCookieStorage = nil
        config.urlCache = nil
        session = URLSession(configuration: config, delegate: NoRedirect(), delegateQueue: nil)
    }
    func call<T: Decodable>(_ path: String, method: String, body: [String: String]? = nil, token: String? = nil) async throws -> T {
        guard ["/login","/workspace","/logout"].contains(path), let url = URL(string:"http://localhost:8765"+path) else { throw FixtureError.invalidRoute }
        var request = URLRequest(url:url)
        request.httpMethod = method
        request.cachePolicy = .reloadIgnoringLocalCacheData
        request.setValue("application/json",forHTTPHeaderField:"Accept")
        request.setValue("native-fixture-v1",forHTTPHeaderField:"X-Nearby-Development")
        if let token = token { request.setValue("Bearer "+token,forHTTPHeaderField:"Authorization") }
        if let body = body {
            request.setValue("application/json",forHTTPHeaderField:"Content-Type")
            request.httpBody = try JSONSerialization.data(withJSONObject:body)
        }
        let (data,response) = try await session.data(for:request)
        guard let http = response as? HTTPURLResponse, (200...299).contains(http.statusCode), data.count <= 131072 else { throw FixtureError.invalidResponse }
        return try JSONDecoder().decode(T.self,from:data)
    }
}

@MainActor private final class PilotModel: ObservableObject {
    @Published var role = "customer"
    @Published var code = ""
    @Published var workspace: Workspace?
    @Published var message = ""
    @Published var busy = false
    private let api = DevelopmentAPI()
    private var token: String?
    private var generation = 0
    func signIn() async {
        guard !busy,code.range(of:"^[A-Za-z0-9_-]{24,128}$",options:.regularExpression) != nil else {
            message = "Enter the generated synthetic code for this department.";return
        }
        let selected=role, access=code
        code="";busy=true;message="Connecting to local pilot…";generation += 1
        let attempt=generation
        do {
            let login:LoginResponse = try await api.call("/login",method:"POST",body:["role":selected,"code":access])
            guard login.mode=="synthetic_native_development",login.role==selected,login.token.range(of:"^[A-Za-z0-9_-]{43}$",options:.regularExpression) != nil else { throw FixtureError.invalidResponse }
            let result:Workspace = try await api.call("/workspace",method:"GET",token:login.token)
            guard result.role==selected,result.mode=="synthetic_native_development" else { throw FixtureError.invalidResponse }
            if attempt==generation { token=login.token;workspace=result;message="";busy=false }
        } catch {
            if attempt==generation { token=nil;workspace=nil;message="Connection failed. Verify the local server and departmental test code.";busy=false }
        }
    }
    func refresh() async {
        guard !busy,let issued=token,let current=workspace else { return }
        busy=true;let attempt=generation
        do {
            let result:Workspace = try await api.call("/workspace",method:"GET",token:issued)
            guard result.role==current.role,result.mode=="synthetic_native_development" else { throw FixtureError.invalidResponse }
            if attempt==generation { workspace=result;busy=false }
        } catch {
            if attempt==generation { workspace=nil;token=nil;busy=false;message="Session or local connection ended. Sign in again." }
        }
    }
    func signOut() async {
        generation += 1;let issued=token;token=nil;workspace=nil;code="";busy=false;message="Signed out on this device."
        if let issued=issued { let _:EmptyResponse? = try? await api.call("/logout",method:"POST",body:[:],token:issued) }
    }
}

private struct PilotView: View {
    @StateObject private var model=PilotModel()
    var body: some View {
        ScrollView {
            VStack(alignment:.leading,spacing:16) {
                VStack(alignment:.leading,spacing:5) {
                    Text("Nearby").font(.largeTitle.bold())
                    Text("Native development pilot").font(.subheadline)
                }.foregroundStyle(.white).frame(maxWidth:.infinity,alignment:.leading).padding(22).background(forest,in:RoundedRectangle(cornerRadius:22))
                if let workspace=model.workspace { dashboard(workspace) } else { login }
            }.padding(20)
        }.background(mint.ignoresSafeArea()).preferredColorScheme(.light)
    }
    private var login: some View {
        VStack(alignment:.leading,spacing:14) {
            Text("Your department").font(.title2.bold()).foregroundStyle(forest)
            Text("Connect to the local synthetic development server. Do not enter a real account password.").foregroundStyle(.secondary)
            VStack(alignment:.leading,spacing:12) {
                Text("Department").font(.subheadline.bold())
                Picker("Department",selection:$model.role) {
                    ForEach(departments.indices,id:\.self) { i in Text(departments[i].1).tag(departments[i].0) }
                }.pickerStyle(.menu).tint(forest)
                Text("Local development code").font(.subheadline.bold())
                SecureField("Ephemeral test code",text:$model.code).textContentType(.password).textInputAutocapitalization(.never).autocorrectionDisabled().padding(12).background(mint,in:RoundedRectangle(cornerRadius:12))
                Button { Task { await model.signIn() } } label: { fullButton(model.busy ? "Connecting…" : "Sign in",primary:true) }.disabled(model.busy)
                if !model.message.isEmpty { Text(model.message).font(.footnote).foregroundStyle(.secondary) }
            }.padding(18).background(.white,in:RoundedRectangle(cornerRadius:18))
        }
    }
    private func fullButton(_ label:String,primary:Bool) -> some View {
        Text(label).font(.headline).frame(maxWidth:.infinity).padding(15).foregroundStyle(primary ? .white : forest).background(primary ? forest : Color(red:0.85,green:0.94,blue:0.88),in:RoundedRectangle(cornerRadius:14))
    }
    private func metric(_ value:Int,_ label:String)->some View {
        VStack(alignment:.leading,spacing:4){Text(String(value)).font(.largeTitle.bold()).foregroundStyle(forest);Text(label).font(.caption).foregroundStyle(.secondary)}
            .frame(maxWidth:.infinity,alignment:.leading).padding(16).background(.white,in:RoundedRectangle(cornerRadius:18))
    }
    private func dashboard(_ workspace:Workspace)->some View {
        VStack(alignment:.leading,spacing:14) {
            Text(workspace.heading).font(.title2.bold()).foregroundStyle(forest)
            Text(workspace.mission).foregroundStyle(.secondary)
            HStack(spacing:10){metric(workspace.active,"Active shipments");metric(workspace.completed,"Completed steps")}
            VStack(alignment:.leading,spacing:10){
                Text("Department queue").font(.headline)
                ForEach(workspace.lanes){lane in HStack{Text(lane.label);Spacer();Text(String(lane.count)).fontWeight(.semibold).foregroundStyle(forest)}.font(.subheadline)}
            }.padding(16).frame(maxWidth:.infinity,alignment:.leading).background(.white,in:RoundedRectangle(cornerRadius:18))
            Text("Assigned shipments").font(.title3.bold()).foregroundStyle(forest)
            ForEach(workspace.items){shipment in
                VStack(alignment:.leading,spacing:7){
                    Text(shipment.tracking).font(.headline).foregroundStyle(forest)
                    Text(shipment.origin+" → "+shipment.destination).font(.subheadline)
                    Text(shipment.status.replacingOccurrences(of:"_",with:" ")+" · "+(shipment.weightKg.map { String(format:"%.1f kg",$0) } ?? "Weight not declared")).font(.caption).foregroundStyle(.secondary)
                    ProgressView(value:Double(max(0,min(shipment.totalSteps,shipment.completedSteps))),total:Double(max(1,shipment.totalSteps))).tint(forest)
                    Text(shipment.done ? "Department step complete" : shipment.ready ? shipment.action : "Awaiting preceding participant").font(.caption.bold()).foregroundStyle(forest)
                }.padding(16).frame(maxWidth:.infinity,alignment:.leading).background(.white,in:RoundedRectangle(cornerRadius:18))
            }
            Text("Read-only synthetic records. No parcel handover, GPS, payment or live-account changes are available in this development build.").font(.footnote).foregroundStyle(.secondary)
            Button {Task {await model.refresh()}} label:{fullButton(model.busy ? "Refreshing…" : "Refresh workspace",primary:true)}.disabled(model.busy)
            Button {Task {await model.signOut()}} label:{fullButton("Sign out",primary:false)}
        }
    }
}
@main struct NearbyDevelopmentApp: App { var body: some Scene { WindowGroup { PilotView() } } }
