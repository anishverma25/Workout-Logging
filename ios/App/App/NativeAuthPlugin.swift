import Foundation
import UIKit
import AuthenticationServices
import Capacitor

/// Sign-in for the store app (docs/store-apps.md, src/app/nativeSignIn.ts), registered by
/// MainViewController. Uses only Apple's own frameworks: no third-party sign-in SDK.
///
/// - `appleSignIn`: the system Sign in with Apple sheet. Returns Apple's identity token, which
///   carries the hashed nonce the page passed in; the page hands both to Supabase.
/// - `webAuth`: opens a sign-in page (Google, through Supabase) in the phone's secure sign-in
///   browser and returns the address it comes back to (`in.macrotrophy.app://auth...`).
@objc(NativeAuthPlugin)
public class NativeAuthPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "NativeAuthPlugin"
    public let jsName = "NativeAuth"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "appleSignIn", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "webAuth", returnType: CAPPluginReturnPromise)
    ]

    private var appleCall: CAPPluginCall?
    private var webSession: ASWebAuthenticationSession?

    @objc func appleSignIn(_ call: CAPPluginCall) {
        let request = ASAuthorizationAppleIDProvider().createRequest()
        request.requestedScopes = [.fullName, .email]
        request.nonce = call.getString("nonce")
        DispatchQueue.main.async {
            self.appleCall?.reject("Replaced by a newer sign-in", "CANCELLED")
            self.appleCall = call
            let controller = ASAuthorizationController(authorizationRequests: [request])
            controller.delegate = self
            controller.presentationContextProvider = self
            controller.performRequests()
        }
    }

    @objc func webAuth(_ call: CAPPluginCall) {
        guard let text = call.getString("url"), let url = URL(string: text),
              let scheme = call.getString("scheme") else {
            call.reject("Missing url or scheme", "BAD_REQUEST")
            return
        }
        DispatchQueue.main.async {
            let session = ASWebAuthenticationSession(url: url, callbackURLScheme: scheme) { [weak self] callback, error in
                self?.webSession = nil
                if let callback = callback {
                    call.resolve(["url": callback.absoluteString])
                } else if let sessionError = error as? ASWebAuthenticationSessionError,
                          sessionError.code == .canceledLogin {
                    call.reject("Cancelled", "CANCELLED")
                } else {
                    call.reject(error?.localizedDescription ?? "Sign-in did not finish", "FAILED")
                }
            }
            session.presentationContextProvider = self
            self.webSession = session
            if !session.start() {
                self.webSession = nil
                call.reject("Could not open the sign-in page", "FAILED")
            }
        }
    }

    fileprivate func anchor() -> ASPresentationAnchor {
        return bridge?.viewController?.view.window ?? ASPresentationAnchor()
    }
}

extension NativeAuthPlugin: ASAuthorizationControllerDelegate {
    public func authorizationController(controller: ASAuthorizationController,
                                        didCompleteWithAuthorization authorization: ASAuthorization) {
        guard let call = appleCall else { return }
        appleCall = nil
        guard let credential = authorization.credential as? ASAuthorizationAppleIDCredential,
              let tokenData = credential.identityToken,
              let token = String(data: tokenData, encoding: .utf8) else {
            call.reject("Apple did not return a sign-in token", "NO_TOKEN")
            return
        }
        var result: [String: Any] = ["identityToken": token, "user": credential.user]
        if let codeData = credential.authorizationCode, let code = String(data: codeData, encoding: .utf8) {
            result["authorizationCode"] = code
        }
        if let given = credential.fullName?.givenName { result["givenName"] = given }
        if let family = credential.fullName?.familyName { result["familyName"] = family }
        call.resolve(result)
    }

    public func authorizationController(controller: ASAuthorizationController,
                                        didCompleteWithError error: Error) {
        guard let call = appleCall else { return }
        appleCall = nil
        if let authError = error as? ASAuthorizationError, authError.code == .canceled {
            call.reject("Cancelled", "CANCELLED")
        } else {
            call.reject(error.localizedDescription, "FAILED")
        }
    }
}

extension NativeAuthPlugin: ASAuthorizationControllerPresentationContextProviding {
    public func presentationAnchor(for controller: ASAuthorizationController) -> ASPresentationAnchor {
        return anchor()
    }
}

extension NativeAuthPlugin: ASWebAuthenticationPresentationContextProviding {
    public func presentationAnchor(for session: ASWebAuthenticationSession) -> ASPresentationAnchor {
        return anchor()
    }
}
